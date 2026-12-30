-- Oferta individual de pausa para el próximo mes de escuela (enlace personal).
-- Aditivo: una tabla privada y funciones nuevas. No modifica funciones, datos ni cuotas existentes.
-- La oferta no genera cuota: recién al aceptar el propio alumno se crea (o recupera) una única cuota futura
-- de pausa, bajo el mismo bloqueo transaccional que admin_programar_pausa_mensual.

CREATE TABLE IF NOT EXISTS private.pausa_ofertas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE DEFAULT (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  alumno_id uuid NOT NULL REFERENCES public.alumnos(id) ON DELETE CASCADE,
  periodo_inicio date NOT NULL,
  periodo_fin date NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid,
  suscripcion_id uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS pausa_ofertas_alumno_periodo_uq
  ON private.pausa_ofertas (alumno_id, periodo_inicio) WHERE revoked_at IS NULL;
ALTER TABLE private.pausa_ofertas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pausa_ofertas FROM PUBLIC, anon, authenticated;
GRANT ALL ON private.pausa_ofertas TO service_role;

-- Estado de la pausa de un mes para un alumno (solo lectura; espejo de las reglas de admin_programar_pausa_mensual).
-- oferta_estado: disponible | pendiente_pago | en_verificacion | pagada | vencida | bloqueada
CREATE OR REPLACE FUNCTION public._pausa_oferta_estado(p_alumno_id uuid, p_ini date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_vig text[] := ARRAY['activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','conciliado'];
  v_hoy date := public._pausa_hoy();
  v_fin date := (p_ini + interval '1 month - 1 day')::date;
  v_alu record; v_plan record; v_conf record; v_ret record;
  v_precio numeric; v_gen text; v_bloqueo text; v_detalle text; v_base jsonb; v_estado text; v_n int;
BEGIN
  SELECT a.id, a.nombre, a.apellido, a.estado INTO v_alu FROM public.alumnos a WHERE a.id = p_alumno_id;
  SELECT p.id, p.nombre, COALESCE(p.precio, 0) AS precio, COALESCE(p.moneda, 'ARS') AS moneda INTO v_plan
  FROM public.planes p WHERE p.categoria = 'pausa' AND p.activo IS NOT FALSE
  ORDER BY p.created_at ASC LIMIT 1;
  IF v_alu.id IS NULL OR v_plan.id IS NULL OR p_ini IS NULL OR p_ini <> date_trunc('month', p_ini)::date THEN
    RETURN jsonb_build_object('ok', true, 'oferta_estado', 'bloqueada', 'bloqueo', 'inconsistente');
  END IF;

  SELECT h.precio_nuevo INTO v_precio FROM public.precio_historial h
  WHERE h.plan_id = v_plan.id AND h.fecha_vigencia <= p_ini
  ORDER BY h.fecha_vigencia DESC, h.fecha_cambio DESC LIMIT 1;
  v_precio := COALESCE(v_precio, v_plan.precio);

  SELECT p.id, p.nombre INTO v_ret
  FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = p_alumno_id AND p.categoria IN ('grupal','pista')
    AND COALESCE(p.es_programa_cerrado, false) = false
    AND s.estado <> 'cancelada' AND s.fecha_inicio < p_ini
  ORDER BY s.fecha_fin DESC NULLS LAST, (p.categoria = 'grupal') DESC, s.created_at DESC LIMIT 1;

  v_base := jsonb_build_object('ok', true,
    'alumno', btrim(COALESCE(v_alu.nombre, '') || ' ' || COALESCE(v_alu.apellido, '')),
    'periodo_inicio', p_ini, 'periodo_fin', v_fin,
    'plan_pausa', v_plan.nombre, 'precio', v_precio, 'moneda', v_plan.moneda,
    'plan_retorno', v_ret.nombre, '_plan_id', v_plan.id, '_ret_id', v_ret.id);

  -- Bloqueos generales (valen también para una cuota de pausa que ya existe y sigue impaga).
  IF v_alu.estado = 'inactivo' THEN
    v_gen := 'alumno_inactivo';
  ELSIF EXISTS (SELECT 1 FROM public.bajas_solicitudes b WHERE b.alumno_id = p_alumno_id AND b.estado IN ('solicitada','programada')) THEN
    v_gen := 'baja';
  ELSIF EXISTS (SELECT 1 FROM public.suscripciones s WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL
                  AND s.estado = ANY(v_vig) AND COALESCE(s.auto_cobro_activo, false)) THEN
    v_gen := 'cobro_automatico';
  END IF;

  SELECT count(*) INTO v_n
  FROM public.suscripciones s
  WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL AND s.estado = ANY(v_vig)
    AND (s.fecha_inicio IS NULL OR s.fecha_inicio <= v_fin)
    AND (s.fecha_fin IS NULL OR s.fecha_fin >= p_ini);

  SELECT s.id, s.estado, s.fecha_inicio, s.fecha_fin, COALESCE(s.precio_final, s.precio_base) AS importe,
         p.nombre, p.categoria INTO v_conf
  FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL AND s.estado = ANY(v_vig)
    AND (s.fecha_inicio IS NULL OR s.fecha_inicio <= v_fin)
    AND (s.fecha_fin IS NULL OR s.fecha_fin >= p_ini)
  ORDER BY (p.categoria = 'pausa') DESC, s.created_at LIMIT 1;

  IF v_conf.id IS NOT NULL AND v_conf.categoria = 'pausa' THEN
    -- Una sola cuota de pausa, por el mes exacto y sin otra cuota superpuesta; si no, lo revisa Administración.
    IF v_n <> 1 OR v_conf.fecha_inicio IS DISTINCT FROM p_ini OR v_conf.fecha_fin IS DISTINCT FROM v_fin THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', 'inconsistente');
    END IF;
    v_base := v_base || jsonb_build_object('suscripcion_id', v_conf.id, 'precio', COALESCE(v_conf.importe, v_precio));
    IF v_conf.estado IN ('activa','conciliado') THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'pagada');
    ELSIF v_conf.estado = 'pendiente_verificacion' THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'en_verificacion');
    ELSIF v_gen IS NOT NULL THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', v_gen);
    END IF;
    RETURN v_base || jsonb_build_object('oferta_estado', 'pendiente_pago');
  END IF;

  IF v_hoy >= p_ini THEN
    RETURN v_base || jsonb_build_object('oferta_estado', 'vencida');
  END IF;

  IF v_conf.id IS NOT NULL THEN
    v_bloqueo := 'cuota_existente'; v_detalle := v_conf.nombre;
  ELSIF v_gen IS NOT NULL THEN
    v_bloqueo := v_gen;
  ELSIF (SELECT count(DISTINCT m) FROM generate_series(1, 2) m
          WHERE EXISTS (SELECT 1 FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
                         WHERE s.alumno_id = p_alumno_id AND p.categoria = 'pausa' AND s.estado <> 'cancelada'
                           AND s.fecha_inicio <= (p_ini - make_interval(months => m) + interval '1 month - 1 day')::date
                           AND s.fecha_fin >= (p_ini - make_interval(months => m))::date)) = 2 THEN
    v_bloqueo := 'tope_dos_meses';
  END IF;

  IF v_bloqueo IS NOT NULL THEN
    RETURN v_base || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', v_bloqueo, 'detalle', v_detalle);
  END IF;
  RETURN v_base || jsonb_build_object('oferta_estado', 'disponible');
END;
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_estado(uuid, date) FROM PUBLIC, anon, authenticated;

-- Administración: crea o reutiliza el enlace personal del mes calendario próximo. No genera cuota.
CREATE OR REPLACE FUNCTION public.admin_pausa_oferta_enlace(p_alumno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_ini date := (date_trunc('month', public._pausa_hoy()) + interval '1 month')::date;
  v_st jsonb; v_o record; v_nueva boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT (public.has_role(v_actor, 'admin'::app_role) OR public.is_super_admin(v_actor)) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  IF p_alumno_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.alumnos a WHERE a.id = p_alumno_id) THEN
    RAISE EXCEPTION 'Alumno inexistente';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || p_alumno_id::text, 0));

  v_st := public._pausa_oferta_estado(p_alumno_id, v_ini);
  IF v_st->>'oferta_estado' IN ('bloqueada','vencida') THEN
    RETURN (v_st - '_plan_id' - '_ret_id' - 'suscripcion_id') || jsonb_build_object('ok', false);
  END IF;

  SELECT o.id, o.token INTO v_o FROM private.pausa_ofertas o
  WHERE o.alumno_id = p_alumno_id AND o.periodo_inicio = v_ini AND o.revoked_at IS NULL;
  IF v_o.id IS NULL THEN
    INSERT INTO private.pausa_ofertas (alumno_id, periodo_inicio, periodo_fin, created_by)
    VALUES (p_alumno_id, v_ini, (v_st->>'periodo_fin')::date, v_actor)
    RETURNING id, token INTO v_o;
    v_nueva := true;
    INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
    VALUES (v_actor, 'admin', 'pausa_oferta_creada', 'pausa_ofertas', v_o.id::text,
            jsonb_build_object('alumno_id', p_alumno_id, 'periodo_inicio', v_ini));
  END IF;

  RETURN (v_st - '_plan_id' - '_ret_id' - 'suscripcion_id')
    || jsonb_build_object('ok', true, 'token', v_o.token, 'reutilizada', NOT v_nueva);
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_pausa_oferta_enlace(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_pausa_oferta_enlace(uuid) TO authenticated;

-- Destinatario de una oferta: la misma regla de identidad que el pago normal de la cuota.
CREATE OR REPLACE FUNCTION public._pausa_oferta_propia(p_token text)
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT o.id FROM private.pausa_ofertas o
  JOIN public.alumnos a ON a.id = o.alumno_id
  WHERE auth.uid() IS NOT NULL AND p_token IS NOT NULL AND length(p_token) >= 32
    AND o.token = p_token AND o.revoked_at IS NULL
    AND (a.user_id = auth.uid() OR lower(btrim(a.email)) = lower(btrim(auth.email())))
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_propia(text) FROM PUBLIC, anon, authenticated;

-- Alumno: ver su oferta. Solo lectura: no escribe nada por abrir el enlace.
CREATE OR REPLACE FUNCTION public.get_my_pausa_oferta(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_o record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  v_id := public._pausa_oferta_propia(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;
  SELECT o.alumno_id, o.periodo_inicio INTO v_o FROM private.pausa_ofertas o WHERE o.id = v_id;
  RETURN public._pausa_oferta_estado(v_o.alumno_id, v_o.periodo_inicio) - '_plan_id' - '_ret_id' - 'detalle';
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_pausa_oferta(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_pausa_oferta(text) TO authenticated;

-- Alumno: aceptar explícitamente. Crea o recupera exactamente una cuota futura de pausa, sin pago ni débito.
CREATE OR REPLACE FUNCTION public.accept_my_pausa_oferta(p_token text, p_periodo date, p_precio numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid; v_o record; v_st jsonb; v_pub jsonb; v_estado text; v_sub uuid; v_notas text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  v_id := public._pausa_oferta_propia(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;
  SELECT o.alumno_id INTO v_o FROM private.pausa_ofertas o WHERE o.id = v_id;

  -- Mismo bloqueo que la programación de Administración: una sola decisión por alumno a la vez.
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || v_o.alumno_id::text, 0));
  SELECT o.id, o.alumno_id, o.periodo_inicio, o.periodo_fin, o.accepted_at INTO v_o
  FROM private.pausa_ofertas o WHERE o.id = v_id AND o.revoked_at IS NULL FOR UPDATE;
  IF v_o.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;

  v_st := public._pausa_oferta_estado(v_o.alumno_id, v_o.periodo_inicio);
  v_estado := v_st->>'oferta_estado';
  v_pub := v_st - '_plan_id' - '_ret_id' - 'detalle';

  IF v_estado IN ('pagada', 'en_verificacion') THEN
    RETURN v_pub || jsonb_build_object('ok', true, 'creada', false);
  END IF;

  IF v_estado = 'pendiente_pago' THEN
    v_sub := (v_st->>'suscripcion_id')::uuid;
    IF v_o.accepted_at IS NULL THEN
      UPDATE private.pausa_ofertas SET accepted_at = now(), accepted_by = v_uid, suscripcion_id = v_sub WHERE id = v_o.id;
      INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
      VALUES (v_uid, 'alumno', 'pausa_oferta_aceptada', 'suscripciones', v_sub::text,
              jsonb_build_object('alumno_id', v_o.alumno_id, 'oferta_id', v_o.id, 'fecha_inicio', v_o.periodo_inicio, 'cuota_existente', true));
    END IF;
    RETURN v_pub || jsonb_build_object('ok', true, 'creada', false);
  END IF;

  IF v_estado <> 'disponible' THEN
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false);
  END IF;
  IF p_periodo IS DISTINCT FROM v_o.periodo_inicio THEN
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'periodo_cambio');
  END IF;
  IF p_precio IS NULL OR abs(p_precio - (v_st->>'precio')::numeric) > 0.01 THEN
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'precio_cambio');
  END IF;

  v_notas := 'PAUSA_PROGRAMADA PAUSA_OFERTA:' || v_o.id::text
    || CASE WHEN v_st->>'_ret_id' IS NULL THEN '' ELSE ' PAUSA_RETORNO_PLAN:' || (v_st->>'_ret_id') END;

  BEGIN
    INSERT INTO public.suscripciones (alumno_id, plan_id, estado, fecha_inicio, fecha_fin,
      metodo_pago, origen_registro, precio_base, precio_final, auto_renovacion, notas)
    VALUES (v_o.alumno_id, (v_st->>'_plan_id')::uuid, 'pendiente', v_o.periodo_inicio, (v_st->>'periodo_fin')::date,
      'pendiente', 'cargado_admin', (v_st->>'precio')::numeric, (v_st->>'precio')::numeric, false, v_notas)
    RETURNING id INTO v_sub;
  EXCEPTION WHEN raise_exception THEN
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'conflicto');
  END;

  UPDATE private.pausa_ofertas SET accepted_at = now(), accepted_by = v_uid, suscripcion_id = v_sub WHERE id = v_o.id;
  INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
  VALUES (v_uid, 'alumno', 'pausa_oferta_aceptada', 'suscripciones', v_sub::text,
          jsonb_build_object('alumno_id', v_o.alumno_id, 'oferta_id', v_o.id, 'fecha_inicio', v_o.periodo_inicio,
                             'fecha_fin', v_st->'periodo_fin', 'precio', v_st->'precio'));

  RETURN v_pub || jsonb_build_object('ok', true, 'creada', true, 'oferta_estado', 'pendiente_pago', 'suscripcion_id', v_sub);
END;
$function$;
REVOKE ALL ON FUNCTION public.accept_my_pausa_oferta(text, date, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_my_pausa_oferta(text, date, numeric) TO authenticated;
