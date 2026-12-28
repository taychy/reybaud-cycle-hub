-- Vinculación inversa Turnera → alumno en altas nuevas confiables.
-- Sin backfill: no modifica reservas ni fichas existentes. Solo cambia reservas_turnera.alumno_id.

-- 1. Marca sin datos personales: reservas vinculadas por reconciliación o desvinculadas a mano.
CREATE TABLE IF NOT EXISTS public.turnera_vinculos_alumno (
  reserva_id uuid PRIMARY KEY REFERENCES public.reservas_turnera(id) ON DELETE CASCADE,
  estado text NOT NULL CHECK (estado IN ('reconciliada_alta','desvinculada_manual')),
  alumno_id uuid REFERENCES public.alumnos(id) ON DELETE SET NULL,
  cc_liberada_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS turnera_vinculos_alumno_alumno_idx ON public.turnera_vinculos_alumno (alumno_id);
ALTER TABLE public.turnera_vinculos_alumno ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.turnera_vinculos_alumno FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.turnera_vinculos_alumno TO authenticated;
GRANT ALL ON public.turnera_vinculos_alumno TO service_role;
DROP POLICY IF EXISTS turnera_vinculos_alumno_admin_select ON public.turnera_vinculos_alumno;
CREATE POLICY turnera_vinculos_alumno_admin_select ON public.turnera_vinculos_alumno
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- 2. Núcleo de documento: DNI (7-8 dígitos) o CUIT/CUIL personal válido (20/23/24/27).
--    NULL = no consta; '?' = consta pero no se puede interpretar con certeza.
CREATE OR REPLACE FUNCTION public._turnera_doc_nucleo(p_doc text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $fn$
DECLARE d text := regexp_replace(COALESCE(p_doc, ''), '\D', '', 'g');
BEGIN
  IF btrim(COALESCE(p_doc, '')) = '' THEN RETURN NULL; END IF;
  IF length(d) IN (7, 8) THEN
    d := ltrim(d, '0');
  ELSIF length(d) = 11 AND left(d, 2) IN ('20','23','24','27') AND public.fiscal_cuit_valido(d) THEN
    d := ltrim(substr(d, 3, 8), '0');
  ELSE
    RETURN '?';
  END IF;
  IF length(d) < 6 THEN RETURN '?'; END IF;
  RETURN d;
END $fn$;

CREATE OR REPLACE FUNCTION public._turnera_nombre_clave(p_nombre text, p_apellido text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $fn$
  SELECT NULLIF(btrim(regexp_replace(translate(lower(COALESCE(p_nombre, '') || ' ' || COALESCE(p_apellido, '')),
    'áàäâéèëêíìïîóòöôúùüûñ', 'aaaaeeeeiiiioooouuuun'), '\s+', ' ', 'g')), '')
$fn$;

-- 3. Reconciliación: como mucho una reserva evaluatoria previa, solo con identidad inequívoca.
CREATE OR REPLACE FUNCTION public._turnera_reconciliar_alta(p_alumno_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  a public.alumnos%ROWTYPE;
  r public.reservas_turnera%ROWTYPE;
  v_emails text[];
  v_tel text;
  v_ids uuid[];
  v_doc_a text;
  v_doc_r text;
  v_nom_a text;
  v_nom_r text;
  v_key text;
BEGIN
  SELECT * INTO a FROM public.alumnos WHERE id = p_alumno_id;
  IF NOT FOUND OR a.estado IS DISTINCT FROM 'activo' OR a.fusionada_en IS NOT NULL THEN RETURN NULL; END IF;

  SELECT array_agg(DISTINCT e ORDER BY e) INTO v_emails
    FROM (SELECT NULLIF(lower(btrim(x)), '') AS e
            FROM unnest(array_append(COALESCE(a.emails_adicionales, ARRAY[]::text[]), a.email)) x) s
   WHERE e IS NOT NULL;
  v_tel := public.normalizar_telefono_ar(a.telefono);
  IF v_emails IS NULL OR v_tel IS NULL THEN RETURN NULL; END IF;

  -- Serializa altas simultáneas que compartan teléfono o correo.
  FOR v_key IN SELECT k FROM unnest(array_append(v_emails, v_tel)) k ORDER BY k LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('turnera_reconciliar_alta:' || v_key, 0));
  END LOOP;

  -- Candidatas por cualquiera de los dos datos: debe haber exactamente una.
  SELECT array_agg(rt.id) INTO v_ids
    FROM public.reservas_turnera rt
    JOIN public.servicios_turnera st ON st.id = rt.servicio_id
   WHERE st.slug = 'clase-evaluatoria'
     AND rt.alumno_id IS NULL
     AND rt.estado_operativo IN ('realizada','reservada')
     AND (NULLIF(lower(btrim(rt.email)), '') = ANY (v_emails)
          OR public.normalizar_telefono_ar(rt.celular) = v_tel);
  IF COALESCE(array_length(v_ids, 1), 0) <> 1 THEN RETURN NULL; END IF;

  SELECT * INTO r FROM public.reservas_turnera WHERE id = v_ids[1] FOR UPDATE;
  IF NOT FOUND OR r.alumno_id IS NOT NULL OR r.estado_operativo NOT IN ('realizada','reservada') THEN RETURN NULL; END IF;

  -- Correo y celular deben coincidir a la vez.
  IF NULLIF(lower(btrim(r.email)), '') IS NULL
     OR NOT (lower(btrim(r.email)) = ANY (v_emails))
     OR public.normalizar_telefono_ar(r.celular) IS DISTINCT FROM v_tel THEN
    RETURN NULL;
  END IF;

  -- Nunca una reserva ya reconciliada o desvinculada a mano.
  IF EXISTS (SELECT 1 FROM public.turnera_vinculos_alumno v WHERE v.reserva_id = r.id) THEN RETURN NULL; END IF;

  -- Documento: si consta en ambos debe coincidir el núcleo; si alguno es dudoso, se excluye.
  v_doc_a := public._turnera_doc_nucleo(a.documento);
  v_doc_r := public._turnera_doc_nucleo(r.documento);
  IF v_doc_a = '?' OR v_doc_r = '?' THEN RETURN NULL; END IF;
  IF v_doc_a IS NOT NULL AND v_doc_r IS NOT NULL AND v_doc_a <> v_doc_r THEN RETURN NULL; END IF;

  -- Fechas de nacimiento contradictorias.
  IF a.fecha_nacimiento IS NOT NULL AND r.fecha_nacimiento IS NOT NULL
     AND a.fecha_nacimiento <> r.fecha_nacimiento THEN
    RETURN NULL;
  END IF;

  -- Ninguna otra ficha, en cualquier estado, puede compartir correo, teléfono, documento o nombre.
  v_nom_a := public._turnera_nombre_clave(a.nombre, a.apellido);
  v_nom_r := public._turnera_nombre_clave(r.nombre, r.apellido);
  IF EXISTS (
    SELECT 1 FROM public.alumnos o
     WHERE o.id <> a.id
       AND (
         NULLIF(lower(btrim(o.email)), '') = ANY (v_emails)
         OR EXISTS (SELECT 1 FROM unnest(COALESCE(o.emails_adicionales, ARRAY[]::text[])) ea
                     WHERE NULLIF(lower(btrim(ea)), '') = ANY (v_emails))
         OR public.normalizar_telefono_ar(o.telefono) = v_tel
         OR public._turnera_doc_nucleo(o.documento) IN (v_doc_a, v_doc_r)
         OR public._turnera_nombre_clave(o.nombre, o.apellido) IN (v_nom_a, v_nom_r)
       )
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.turnera_vinculos_alumno (reserva_id, estado, alumno_id)
  VALUES (r.id, 'reconciliada_alta', a.id);

  UPDATE public.reservas_turnera SET alumno_id = a.id WHERE id = r.id AND alumno_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'turnera_reconciliar_alta: reserva modificada en paralelo'; END IF;

  RETURN r.id;
END $fn$;

-- 4. Disparador en la ficha: solo altas nuevas por canal confiable.
CREATE OR REPLACE FUNCTION public.tg_alumno_reconciliar_turnera_alta()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_uid uuid;
  v_admin boolean := false;
  v_ok boolean := false;
BEGIN
  IF NEW.estado IS DISTINCT FROM 'activo' THEN RETURN NEW; END IF;
  BEGIN
    v_uid := auth.uid();
    v_admin := v_uid IS NOT NULL
               AND v_uid IS DISTINCT FROM NEW.user_id
               AND public.has_role(v_uid, 'admin'::public.app_role);
    IF TG_OP = 'INSERT' THEN
      -- Alta por invitación del servidor (invite-user) o cargada por administración.
      v_ok := v_admin OR (auth.role() = 'service_role' AND NEW.invited_at IS NOT NULL);
    ELSE
      -- Aprobación: administración activa por primera vez una ficha que nunca fue dada de baja.
      v_ok := v_admin
              AND OLD.estado IS DISTINCT FROM 'activo'
              AND NEW.fecha_baja IS NULL AND OLD.fecha_baja IS NULL
              AND NEW.reactivada_at IS NULL;
    END IF;
    IF v_ok THEN
      PERFORM public._turnera_reconciliar_alta(NEW.id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Nunca bloquea el alta ni registra datos personales.
    RAISE WARNING 'turnera_reconciliar_alta omitida (%)', SQLSTATE;
  END;
  RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS trg_alumno_reconciliar_turnera_alta_ins ON public.alumnos;
CREATE TRIGGER trg_alumno_reconciliar_turnera_alta_ins
  AFTER INSERT ON public.alumnos
  FOR EACH ROW WHEN (NEW.estado = 'activo')
  EXECUTE FUNCTION public.tg_alumno_reconciliar_turnera_alta();
DROP TRIGGER IF EXISTS trg_alumno_reconciliar_turnera_alta_upd ON public.alumnos;
CREATE TRIGGER trg_alumno_reconciliar_turnera_alta_upd
  AFTER UPDATE OF estado ON public.alumnos
  FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado AND NEW.estado = 'activo')
  EXECUTE FUNCTION public.tg_alumno_reconciliar_turnera_alta();

-- 5. Marca de desvinculación manual (y limpieza si administración vincula a otra ficha).
CREATE OR REPLACE FUNCTION public.tg_turnera_vinculo_marca()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  IF NEW.alumno_id IS NULL THEN
    INSERT INTO public.turnera_vinculos_alumno (reserva_id, estado, alumno_id)
    VALUES (NEW.id, 'desvinculada_manual', OLD.alumno_id)
    ON CONFLICT (reserva_id) DO UPDATE
      SET estado = 'desvinculada_manual', alumno_id = EXCLUDED.alumno_id,
          cc_liberada_at = NULL, updated_at = now();
  ELSE
    DELETE FROM public.turnera_vinculos_alumno v
     WHERE v.reserva_id = NEW.id
       AND NOT (v.estado = 'reconciliada_alta' AND v.alumno_id = NEW.alumno_id);
  END IF;
  RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS trg_turnera_vinculo_marca ON public.reservas_turnera;
CREATE TRIGGER trg_turnera_vinculo_marca
  AFTER UPDATE OF alumno_id ON public.reservas_turnera
  FOR EACH ROW WHEN (OLD.alumno_id IS DISTINCT FROM NEW.alumno_id)
  EXECUTE FUNCTION public.tg_turnera_vinculo_marca();

REVOKE ALL ON FUNCTION public._turnera_reconciliar_alta(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_alumno_reconciliar_turnera_alta() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_turnera_vinculo_marca() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._turnera_doc_nucleo(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._turnera_nombre_clave(text, text) FROM PUBLIC, anon, authenticated;

-- 6. Cuenta corriente: misma función vigente, con la guarda acotada a reservas reconciliadas.
CREATE OR REPLACE FUNCTION public.sync_turnera_cuenta_corriente()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_concepto text;
  v_precio numeric;
  v_pago numeric;
  v_op text;
  v_is_cancelled boolean;
  v_is_paid boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  v_is_cancelled := COALESCE(NEW.estado_operativo, '') LIKE 'cancelada%';

  IF NEW.alumno_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Vinculación inversa por alta confiable (turnera_vinculos_alumno): el vínculo por sí solo
  -- no genera ni modifica movimientos; el flujo normal vuelve con el primer cambio económico real.
  IF TG_OP = 'UPDATE' AND EXISTS (
    SELECT 1 FROM public.turnera_vinculos_alumno v
     WHERE v.reserva_id = NEW.id
       AND v.estado = 'reconciliada_alta'
       AND v.alumno_id = NEW.alumno_id
       AND v.cc_liberada_at IS NULL
  ) THEN
    IF OLD.precio_snapshot IS NOT DISTINCT FROM NEW.precio_snapshot
       AND OLD.moneda_snapshot IS NOT DISTINCT FROM NEW.moneda_snapshot
       AND OLD.pago_monto IS NOT DISTINCT FROM NEW.pago_monto
       AND OLD.pago_estado IS NOT DISTINCT FROM NEW.pago_estado
       AND OLD.estado_economico IS NOT DISTINCT FROM NEW.estado_economico
       AND OLD.metodo_pago IS NOT DISTINCT FROM NEW.metodo_pago THEN
      RETURN NEW;
    END IF;
    UPDATE public.turnera_vinculos_alumno
       SET cc_liberada_at = now(), updated_at = now()
     WHERE reserva_id = NEW.id;
  END IF;

  v_precio := COALESCE(NEW.precio_snapshot, 0);
  v_pago := COALESCE(NEW.pago_monto, 0);

  SELECT nombre INTO v_concepto FROM public.servicios_turnera WHERE id = NEW.servicio_id;
  v_concepto := 'Turnera: ' || COALESCE(v_concepto, 'servicio') || ' — ' || to_char(NEW.fecha, 'DD/MM/YYYY') || ' ' || to_char(NEW.hora_inicio, 'HH24:MI');
  v_op := 'reserva_turnera:' || NEW.id::text;

  IF v_is_cancelled THEN
    DELETE FROM public.cuenta_ajustes
      WHERE aplicado_a_fuente_tabla = 'reservas_turnera'
        AND aplicado_a_fuente_id = NEW.id
        AND (tipo <> 'credito' OR aplicado_a_fuente_id IS NULL OR referencia_externa = v_op);
    RETURN NEW;
  END IF;

  -- Cargo (deuda)
  IF v_precio > 0 THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.cuenta_ajustes
      WHERE aplicado_a_fuente_tabla = 'reservas_turnera'
        AND aplicado_a_fuente_id = NEW.id
        AND tipo = 'cargo'
    ) THEN
      INSERT INTO public.cuenta_ajustes (alumno_id, tipo, concepto, monto, moneda, fecha, notas, referencia_externa, aplicado_a_fuente_tabla, aplicado_a_fuente_id)
      VALUES (NEW.alumno_id, 'cargo', v_concepto, v_precio, COALESCE(NEW.moneda_snapshot, 'ARS'), NEW.fecha, 'Alta automática desde reserva de turnera', v_op, 'reservas_turnera', NEW.id);
    ELSE
      UPDATE public.cuenta_ajustes
        SET monto = v_precio, concepto = v_concepto, moneda = COALESCE(NEW.moneda_snapshot, 'ARS'), fecha = NEW.fecha
        WHERE aplicado_a_fuente_tabla = 'reservas_turnera'
          AND aplicado_a_fuente_id = NEW.id
          AND tipo = 'cargo';
    END IF;
  END IF;

  -- Considerar pagado si estado_economico='pagado' o pago_estado='aprobado'
  v_is_paid := COALESCE(NEW.estado_economico, '') = 'pagado' OR COALESCE(NEW.pago_estado, '') = 'aprobado';

  IF v_is_paid AND v_pago > 0 THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.cuenta_ajustes
      WHERE aplicado_a_fuente_tabla = 'reservas_turnera'
        AND aplicado_a_fuente_id = NEW.id
        AND tipo = 'credito'
    ) THEN
      INSERT INTO public.cuenta_ajustes (alumno_id, tipo, concepto, monto, moneda, fecha, notas, medio_pago, referencia_externa, aplicado_a_fuente_tabla, aplicado_a_fuente_id)
      VALUES (NEW.alumno_id, 'credito', 'Pago ' || v_concepto, v_pago, COALESCE(NEW.moneda_snapshot, 'ARS'), NEW.fecha, 'Pago registrado desde turnera', COALESCE(NEW.metodo_pago, 'otro'), v_op, 'reservas_turnera', NEW.id);
    ELSE
      UPDATE public.cuenta_ajustes
        SET monto = v_pago, medio_pago = COALESCE(NEW.metodo_pago, medio_pago), fecha = NEW.fecha
        WHERE aplicado_a_fuente_tabla = 'reservas_turnera'
          AND aplicado_a_fuente_id = NEW.id
          AND tipo = 'credito';
    END IF;
  ELSIF NOT v_is_paid THEN
    DELETE FROM public.cuenta_ajustes
      WHERE aplicado_a_fuente_tabla = 'reservas_turnera'
        AND aplicado_a_fuente_id = NEW.id
        AND tipo = 'credito'
        AND referencia_externa = v_op;
  END IF;

  RETURN NEW;
END;
$function$;
