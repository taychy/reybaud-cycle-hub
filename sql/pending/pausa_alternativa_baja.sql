-- Pausa de un mes como alternativa a la baja de la escuela. Aditivo: columnas nuevas en private.pausa_ofertas y funciones.
-- Reutiliza la oferta individual (0205) y el control de débito externo (0206). Reglas:
--  * Abrir, cerrar o ignorar la alternativa no escribe nada. Generar o abrir un enlace no cambia la baja.
--  * Solo el propio alumno, con su sesión y consentimiento explícito para ESA solicitud, la reemplaza: en una sola
--    transacción la baja pasa a 'evitada' (con auditoría y tarea cerrada) y se crea o recupera una única cuota futura
--    de pausa, sin autorrenovación. Si algo falla, la baja queda intacta.
--  * Baja 'solicitada', o 'programada' solo si conserva cobertura hasta fin del mes actual y rige el primer día de la pausa.
--  * Si la baja cambió de estado o de fecha desde que se generó el enlace, esa autorización ya no vale.
--  * Reintento: la misma cuota; nunca se reactiva la baja ni se duplica.

ALTER TABLE private.pausa_ofertas
  ADD COLUMN IF NOT EXISTS baja_solicitud_id uuid REFERENCES public.bajas_solicitudes(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS baja_estado text,
  ADD COLUMN IF NOT EXISTS baja_efectiva_desde date,
  ADD COLUMN IF NOT EXISTS baja_reemplazada_at timestamptz,
  ADD COLUMN IF NOT EXISTS origen text NOT NULL DEFAULT 'admin';
CREATE INDEX IF NOT EXISTS pausa_ofertas_baja_idx ON private.pausa_ofertas (baja_solicitud_id) WHERE baja_solicitud_id IS NOT NULL;

-- Estado de la pausa de un mes, pudiendo no contar UNA baja concreta (la que la pausa reemplazaría). Mismas reglas que 0206.
CREATE OR REPLACE FUNCTION public._pausa_oferta_estado(p_alumno_id uuid, p_ini date, p_omitir_baja uuid)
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
  ELSIF EXISTS (SELECT 1 FROM public.bajas_solicitudes b WHERE b.alumno_id = p_alumno_id AND b.estado IN ('solicitada','programada')
                  AND b.id IS DISTINCT FROM p_omitir_baja) THEN
    v_gen := 'baja';
  ELSIF EXISTS (SELECT 1 FROM public.suscripciones s WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL
                  AND s.estado = ANY(v_vig) AND COALESCE(s.auto_cobro_activo, false)) THEN
    v_gen := 'cobro_automatico';
  -- Indicio de débito recurrente externo de Mercado Pago sin baja verificada (no prueba que siga activo): lo revisa Administración.
  ELSIF EXISTS (SELECT 1 FROM public.mp_preapprovals m
                 WHERE m.alumno_id = p_alumno_id AND m.estado IN ('confirmado','detectado'))
     OR EXISTS (SELECT 1 FROM public.suscripciones s
                 WHERE s.alumno_id = p_alumno_id AND s.mp_preapproval_id IS NOT NULL
                   AND lower(COALESCE(s.mp_preapproval_status, '')) IN ('authorized','pending')) THEN
    v_gen := 'debito_externo';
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
REVOKE ALL ON FUNCTION public._pausa_oferta_estado(uuid, date, uuid) FROM PUBLIC, anon, authenticated;

-- La versión de dos argumentos (oferta general y espejo de Programar pausa) sigue bloqueando cualquier baja abierta.
CREATE OR REPLACE FUNCTION public._pausa_oferta_estado(p_alumno_id uuid, p_ini date)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$ SELECT public._pausa_oferta_estado(p_alumno_id, p_ini, NULL::uuid) $function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_estado(uuid, date) FROM PUBLIC, anon, authenticated;

-- ¿Esta baja puede reemplazarse por la pausa que empieza en p_ini? Devuelve su estado o NULL.
CREATE OR REPLACE FUNCTION public._pausa_baja_sustituible(p_baja_id uuid, p_alumno_id uuid, p_ini date)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN b.estado = 'solicitada' THEN 'solicitada'
    WHEN b.estado = 'programada' AND b.efectiva_desde = p_ini AND b.cobertura_hasta = p_ini - 1
         AND public._baja_cobertura_hasta(b.alumno_id, public._pausa_hoy()) = p_ini - 1 THEN 'programada'
  END
  FROM public.bajas_solicitudes b
  WHERE b.id = p_baja_id AND b.alumno_id = p_alumno_id
$function$;
REVOKE ALL ON FUNCTION public._pausa_baja_sustituible(uuid, uuid, date) FROM PUBLIC, anon, authenticated;

-- Baja que una oferta todavía puede reemplazar ('baja'), o si su autorización caducó ('cambio').
CREATE OR REPLACE FUNCTION public._pausa_oferta_baja(p_oferta_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN o.baja_solicitud_id IS NULL OR o.baja_reemplazada_at IS NOT NULL THEN jsonb_build_object('cambio', false)
    WHEN EXISTS (SELECT 1 FROM public.bajas_solicitudes b
                  WHERE b.id = o.baja_solicitud_id AND b.estado = o.baja_estado
                    AND b.efectiva_desde IS NOT DISTINCT FROM o.baja_efectiva_desde)
         AND public._pausa_baja_sustituible(o.baja_solicitud_id, o.alumno_id, o.periodo_inicio) IS NOT NULL
      THEN jsonb_build_object('cambio', false, 'baja', o.baja_solicitud_id)
    ELSE jsonb_build_object('cambio', true)
  END
  FROM private.pausa_ofertas o WHERE o.id = p_oferta_id
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_baja(uuid) FROM PUBLIC, anon, authenticated;

-- El alumno es la persona de la sesión (misma identidad que el pago de la cuota).
CREATE OR REPLACE FUNCTION public._pausa_alumno_propio(p_alumno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.alumnos a WHERE a.id = p_alumno_id
      AND (a.user_id = auth.uid() OR lower(btrim(a.email)) = lower(btrim(auth.email()))))
$function$;
REVOKE ALL ON FUNCTION public._pausa_alumno_propio(uuid) FROM PUBLIC, anon, authenticated;

-- Alternativa dentro del pedido de baja: solo con plan de escuela vigente y con precio (los bonificados van por invitación),
-- sin baja ya aprobada y con, a lo sumo, una solicitud en revisión.
CREATE OR REPLACE FUNCTION public._pausa_alternativa_contexto(p_alumno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_hoy date := public._pausa_hoy();
  v_ini date := (date_trunc('month', public._pausa_hoy()) + interval '1 month')::date;
  v_n int; v_baja uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.bajas_solicitudes b WHERE b.alumno_id = p_alumno_id AND b.estado = 'programada') THEN
    RETURN jsonb_build_object('elegible', false);
  END IF;
  SELECT count(*), (array_agg(b.id))[1] INTO v_n, v_baja
  FROM public.bajas_solicitudes b WHERE b.alumno_id = p_alumno_id AND b.estado = 'solicitada';
  IF v_n > 1 THEN RETURN jsonb_build_object('elegible', false); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
    WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL
      AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','conciliado')
      AND p.categoria IN ('grupal','pista') AND COALESCE(p.es_programa_cerrado, false) = false
      AND s.fecha_inicio <= v_hoy AND s.fecha_fin >= v_hoy
      AND COALESCE(s.precio_final, s.precio_base, 0) > 0) THEN
    RETURN jsonb_build_object('elegible', false);
  END IF;
  RETURN jsonb_build_object('elegible', true, 'ini', v_ini, 'baja', v_baja);
END;
$function$;
REVOKE ALL ON FUNCTION public._pausa_alternativa_contexto(uuid) FROM PUBLIC, anon, authenticated;

-- Aceptación (núcleo interno): crea o recupera la única cuota futura de pausa y, si la oferta reemplaza una baja,
-- la deja 'evitada' en la misma transacción. Quien llama ya verificó que la oferta es de la sesión.
CREATE OR REPLACE FUNCTION public._pausa_oferta_aceptar(p_oferta_id uuid, p_periodo date, p_precio numeric,
                                                        p_baja_id uuid, p_consiente boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_o record; v_b jsonb; v_omit uuid; v_prev text; v_st jsonb; v_pub jsonb; v_estado text; v_sub uuid; v_notas text;
  v_creada boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  SELECT o.alumno_id INTO v_o FROM private.pausa_ofertas o WHERE o.id = p_oferta_id;
  IF v_o.alumno_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;

  -- Mismo bloqueo que la programación de Administración: una sola decisión por alumno a la vez.
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || v_o.alumno_id::text, 0));
  SELECT o.id, o.alumno_id, o.periodo_inicio, o.periodo_fin, o.accepted_at, o.baja_solicitud_id, o.baja_reemplazada_at INTO v_o
  FROM private.pausa_ofertas o WHERE o.id = p_oferta_id AND o.revoked_at IS NULL FOR UPDATE;
  IF v_o.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;

  -- Bloqueo de la solicitud exacta: si Administración la está resolviendo, se espera y se relee.
  IF v_o.baja_solicitud_id IS NOT NULL AND v_o.baja_reemplazada_at IS NULL THEN
    SELECT b.estado INTO v_prev FROM public.bajas_solicitudes b WHERE b.id = v_o.baja_solicitud_id FOR UPDATE;
  END IF;
  v_b := public._pausa_oferta_baja(v_o.id);
  IF (v_b->>'cambio')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'baja_cambio');
  END IF;
  v_omit := (v_b->>'baja')::uuid;

  v_st := public._pausa_oferta_estado(v_o.alumno_id, v_o.periodo_inicio, v_omit);
  v_estado := v_st->>'oferta_estado';
  v_pub := v_st - '_plan_id' - '_ret_id' - 'detalle';

  IF v_estado IN ('pagada', 'en_verificacion') THEN
    RETURN v_pub || jsonb_build_object('ok', true, 'creada', false);
  END IF;
  IF v_estado NOT IN ('disponible', 'pendiente_pago') THEN
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false);
  END IF;
  IF v_estado = 'disponible' OR v_omit IS NOT NULL THEN
    IF p_periodo IS DISTINCT FROM v_o.periodo_inicio THEN
      RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'periodo_cambio');
    END IF;
    IF p_precio IS NULL OR abs(p_precio - (v_st->>'precio')::numeric) > 0.01 THEN
      RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'precio_cambio');
    END IF;
  END IF;
  -- Reemplazar una baja exige el consentimiento explícito del alumno para esa solicitud exacta.
  IF v_omit IS NOT NULL AND (p_baja_id IS DISTINCT FROM v_omit OR p_consiente IS NOT TRUE) THEN
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'consentimiento',
                                       'baja_solicitud_id', v_omit, 'reemplaza_baja', true);
  END IF;

  BEGIN
    IF v_omit IS NOT NULL THEN
      UPDATE public.bajas_solicitudes
      SET estado = 'evitada', evitada_at = now(), evitada_por_user_id = v_uid, updated_at = now(),
          evitada_motivo = 'Reemplazada por la pausa de ' || to_char(v_o.periodo_inicio, 'MM/YYYY') || ', aceptada por el alumno'
      WHERE id = v_omit AND estado = v_prev;
      IF NOT FOUND THEN RAISE EXCEPTION 'La baja cambió'; END IF;
      UPDATE public.tareas
      SET estado = 'hecha', cerrada_at = now(),
          nota_cierre = COALESCE(nota_cierre, 'El alumno reemplazó la baja por una pausa de un mes')
      WHERE origen = 'baja_solicitada' AND entidad_id = v_omit::text AND estado IN ('pendiente','en_curso','pospuesta');
    END IF;

    IF v_estado = 'pendiente_pago' THEN
      v_sub := (v_st->>'suscripcion_id')::uuid;
    ELSE
      v_notas := 'PAUSA_PROGRAMADA PAUSA_OFERTA:' || v_o.id::text
        || CASE WHEN v_st->>'_ret_id' IS NULL THEN '' ELSE ' PAUSA_RETORNO_PLAN:' || (v_st->>'_ret_id') END;
      INSERT INTO public.suscripciones (alumno_id, plan_id, estado, fecha_inicio, fecha_fin,
        metodo_pago, origen_registro, precio_base, precio_final, auto_renovacion, notas)
      VALUES (v_o.alumno_id, (v_st->>'_plan_id')::uuid, 'pendiente', v_o.periodo_inicio, (v_st->>'periodo_fin')::date,
        'pendiente', 'cargado_admin', (v_st->>'precio')::numeric, (v_st->>'precio')::numeric, false, v_notas)
      RETURNING id INTO v_sub;
      v_creada := true;
    END IF;
  EXCEPTION WHEN raise_exception THEN
    -- Se deshace todo lo de este bloque: la baja queda como estaba y no hay cuota nueva.
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'conflicto');
  END;

  IF v_omit IS NOT NULL THEN
    INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
    VALUES (v_uid, auth.email(), 'alumno', 'baja_reemplazada_por_pausa', 'alumno', v_o.alumno_id::text,
            jsonb_build_object('solicitud_id', v_omit, 'estado_previo', v_prev, 'oferta_id', v_o.id, 'suscripcion_id', v_sub,
                               'periodo_inicio', v_o.periodo_inicio, 'precio', v_st->'precio', 'consentimiento', true));
  END IF;
  IF v_creada OR v_o.accepted_at IS NULL OR v_omit IS NOT NULL THEN
    UPDATE private.pausa_ofertas
    SET accepted_at = COALESCE(accepted_at, now()), accepted_by = COALESCE(accepted_by, v_uid), suscripcion_id = v_sub,
        baja_reemplazada_at = CASE WHEN v_omit IS NOT NULL THEN now() ELSE baja_reemplazada_at END
    WHERE id = v_o.id;
  END IF;
  IF v_creada OR v_o.accepted_at IS NULL THEN
    INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
    VALUES (v_uid, 'alumno', 'pausa_oferta_aceptada', 'suscripciones', v_sub::text,
            jsonb_build_object('alumno_id', v_o.alumno_id, 'oferta_id', v_o.id, 'fecha_inicio', v_o.periodo_inicio,
                               'fecha_fin', v_st->'periodo_fin', 'precio', v_st->'precio', 'cuota_existente', NOT v_creada,
                               'baja_reemplazada', v_omit));
  END IF;

  RETURN v_pub || jsonb_build_object('ok', true, 'creada', v_creada, 'oferta_estado', 'pendiente_pago', 'suscripcion_id', v_sub,
                                     'baja_reemplazada', v_omit IS NOT NULL);
END;
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_aceptar(uuid, date, numeric, uuid, boolean) FROM PUBLIC, anon, authenticated;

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
  -- Un enlace atado a una baja que ya no está pendiente de reemplazo no se reutiliza: su autorización caducó.
  IF v_o.id IS NOT NULL AND EXISTS (SELECT 1 FROM private.pausa_ofertas o WHERE o.id = v_o.id
                                      AND o.baja_solicitud_id IS NOT NULL AND o.baja_reemplazada_at IS NULL) THEN
    UPDATE private.pausa_ofertas SET revoked_at = now() WHERE id = v_o.id;
    SELECT NULL::uuid AS id, NULL::text AS token INTO v_o;
  END IF;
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


-- Administración: enlace de pausa como alternativa a UNA solicitud de baja. No cambia la baja ni genera cuota.
CREATE OR REPLACE FUNCTION public.admin_pausa_oferta_baja_enlace(p_solicitud_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_ini date := (date_trunc('month', public._pausa_hoy()) + interval '1 month')::date;
  v_alumno uuid; v_b record; v_tipo text; v_st jsonb; v_pub jsonb; v_o record; v_nueva boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT (public.has_role(v_actor, 'admin'::app_role) OR public.is_super_admin(v_actor)) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  SELECT b.alumno_id INTO v_alumno FROM public.bajas_solicitudes b WHERE b.id = p_solicitud_id;
  IF v_alumno IS NULL THEN RAISE EXCEPTION 'Solicitud inexistente'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || v_alumno::text, 0));

  SELECT b.id, b.estado, b.efectiva_desde INTO v_b FROM public.bajas_solicitudes b WHERE b.id = p_solicitud_id FOR SHARE;
  v_tipo := public._pausa_baja_sustituible(p_solicitud_id, v_alumno, v_ini);
  IF v_tipo IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'baja_no_elegible');
  END IF;

  v_st := public._pausa_oferta_estado(v_alumno, v_ini, p_solicitud_id);
  v_pub := v_st - '_plan_id' - '_ret_id' - 'suscripcion_id';
  IF v_st->>'oferta_estado' <> 'disponible' THEN
    IF v_st->>'oferta_estado' NOT IN ('bloqueada', 'vencida') THEN
      v_pub := v_pub || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', 'inconsistente');
    END IF;
    RETURN v_pub || jsonb_build_object('ok', false);
  END IF;

  SELECT o.id, o.token, (o.baja_solicitud_id = p_solicitud_id AND o.baja_reemplazada_at IS NULL AND o.baja_estado = v_b.estado
                         AND o.baja_efectiva_desde IS NOT DISTINCT FROM v_b.efectiva_desde) AS vale INTO v_o
  FROM private.pausa_ofertas o
  WHERE o.alumno_id = v_alumno AND o.periodo_inicio = v_ini AND o.revoked_at IS NULL FOR UPDATE;
  IF v_o.id IS NOT NULL AND v_o.vale IS NOT TRUE THEN
    UPDATE private.pausa_ofertas SET revoked_at = now() WHERE id = v_o.id;
    SELECT NULL::uuid AS id, NULL::text AS token INTO v_o;
  END IF;
  IF v_o.id IS NULL THEN
    INSERT INTO private.pausa_ofertas (alumno_id, periodo_inicio, periodo_fin, created_by, baja_solicitud_id, baja_estado, baja_efectiva_desde)
    VALUES (v_alumno, v_ini, (v_st->>'periodo_fin')::date, v_actor, p_solicitud_id, v_b.estado, v_b.efectiva_desde)
    RETURNING id, token INTO v_o;
    v_nueva := true;
    INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
    VALUES (v_actor, 'admin', 'pausa_oferta_creada', 'pausa_ofertas', v_o.id::text,
            jsonb_build_object('alumno_id', v_alumno, 'periodo_inicio', v_ini, 'baja_solicitud_id', p_solicitud_id, 'baja_estado', v_b.estado));
  END IF;

  RETURN v_pub || jsonb_build_object('ok', true, 'token', v_o.token, 'reutilizada', NOT v_nueva,
                                     'baja_solicitud_id', p_solicitud_id, 'baja_estado', v_b.estado, 'reemplaza_baja', true);
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_pausa_oferta_baja_enlace(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_pausa_oferta_baja_enlace(uuid) TO authenticated;

-- Alumno: ver su oferta. Solo lectura. Si reemplazaría una baja, lo dice; si esa baja cambió, el enlace ya no vale.
CREATE OR REPLACE FUNCTION public.get_my_pausa_oferta(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_o record; v_b jsonb; v_st jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  v_id := public._pausa_oferta_propia(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;
  SELECT o.alumno_id, o.periodo_inicio INTO v_o FROM private.pausa_ofertas o WHERE o.id = v_id;
  v_b := public._pausa_oferta_baja(v_id);
  IF (v_b->>'cambio')::boolean THEN
    RETURN jsonb_build_object('ok', true, 'oferta_estado', 'bloqueada', 'bloqueo', 'baja_cambio');
  END IF;
  v_st := public._pausa_oferta_estado(v_o.alumno_id, v_o.periodo_inicio, (v_b->>'baja')::uuid) - '_plan_id' - '_ret_id' - 'detalle';
  IF v_b ? 'baja' THEN
    v_st := v_st || jsonb_build_object('baja_solicitud_id', v_b->>'baja', 'reemplaza_baja', true);
  END IF;
  RETURN v_st;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_pausa_oferta(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_pausa_oferta(text) TO authenticated;

-- Alumno: aceptar una oferta sin reemplazo de baja (misma firma de 0205). Una oferta atada a una baja exige la otra función.
CREATE OR REPLACE FUNCTION public.accept_my_pausa_oferta(p_token text, p_periodo date, p_precio numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  v_id := public._pausa_oferta_propia(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;
  RETURN public._pausa_oferta_aceptar(v_id, p_periodo, p_precio, NULL, false);
END;
$function$;
REVOKE ALL ON FUNCTION public.accept_my_pausa_oferta(text, date, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_my_pausa_oferta(text, date, numeric) TO authenticated;

-- Alumno: aceptar desde el enlace reemplazando SU baja, con consentimiento explícito para esa solicitud exacta.
CREATE OR REPLACE FUNCTION public.accept_my_pausa_oferta_baja(p_token text, p_periodo date, p_precio numeric,
                                                              p_baja_solicitud_id uuid, p_consiente boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  v_id := public._pausa_oferta_propia(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;
  RETURN public._pausa_oferta_aceptar(v_id, p_periodo, p_precio, p_baja_solicitud_id, p_consiente);
END;
$function$;
REVOKE ALL ON FUNCTION public.accept_my_pausa_oferta_baja(text, date, numeric, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_my_pausa_oferta_baja(text, date, numeric, uuid, boolean) TO authenticated;

-- Alumno: alternativa de pausa dentro del pedido de baja. Solo lectura.
CREATE OR REPLACE FUNCTION public.get_my_pausa_alternativa_baja(p_alumno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_c jsonb; v_st jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  IF NOT public._pausa_alumno_propio(p_alumno_id) THEN
    RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible');
  END IF;
  v_c := public._pausa_alternativa_contexto(p_alumno_id);
  IF NOT (v_c->>'elegible')::boolean THEN
    RETURN jsonb_build_object('ok', true, 'oferta_estado', 'no_disponible');
  END IF;
  v_st := public._pausa_oferta_estado(p_alumno_id, (v_c->>'ini')::date, (v_c->>'baja')::uuid) - '_plan_id' - '_ret_id' - 'detalle';
  IF v_c->>'baja' IS NOT NULL THEN
    v_st := v_st || jsonb_build_object('baja_solicitud_id', v_c->>'baja', 'reemplaza_baja', true);
  END IF;
  RETURN v_st;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_pausa_alternativa_baja(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_pausa_alternativa_baja(uuid) TO authenticated;

-- Alumno: aceptar la alternativa desde el pedido de baja. Si tiene una solicitud en revisión, la reemplaza solo con
-- consentimiento explícito para esa solicitud. Si algo no valida, no queda ninguna escritura (ni el enlace interno).
CREATE OR REPLACE FUNCTION public.accept_my_pausa_alternativa_baja(p_alumno_id uuid, p_periodo date, p_precio numeric,
                                                                   p_baja_solicitud_id uuid, p_consiente boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_c jsonb; v_ini date; v_baja uuid; v_o record; v_r jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  IF NOT public._pausa_alumno_propio(p_alumno_id) THEN
    RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || p_alumno_id::text, 0));
  PERFORM 1 FROM public.bajas_solicitudes b
  WHERE b.alumno_id = p_alumno_id AND b.estado IN ('solicitada','programada') FOR UPDATE;

  v_c := public._pausa_alternativa_contexto(p_alumno_id);
  IF NOT (v_c->>'elegible')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'no_disponible');
  END IF;
  v_ini := (v_c->>'ini')::date; v_baja := (v_c->>'baja')::uuid;
  IF v_baja IS DISTINCT FROM p_baja_solicitud_id THEN
    RETURN jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'baja_cambio');
  END IF;

  BEGIN
    SELECT o.id, ((v_baja IS NULL AND (o.baja_solicitud_id IS NULL OR o.baja_reemplazada_at IS NOT NULL))
                  OR (v_baja IS NOT NULL AND o.baja_solicitud_id = v_baja AND o.baja_reemplazada_at IS NULL
                      AND o.baja_estado = 'solicitada')) AS vale INTO v_o
    FROM private.pausa_ofertas o
    WHERE o.alumno_id = p_alumno_id AND o.periodo_inicio = v_ini AND o.revoked_at IS NULL FOR UPDATE;
    IF v_o.id IS NOT NULL AND v_o.vale IS NOT TRUE THEN
      UPDATE private.pausa_ofertas SET revoked_at = now() WHERE id = v_o.id;
      SELECT NULL::uuid AS id, NULL::text AS token INTO v_o;
    END IF;
    IF v_o.id IS NULL THEN
      INSERT INTO private.pausa_ofertas (alumno_id, periodo_inicio, periodo_fin, created_by, origen, baja_solicitud_id, baja_estado)
      VALUES (p_alumno_id, v_ini, (v_ini + interval '1 month - 1 day')::date, v_uid, 'alumno_baja', v_baja,
              CASE WHEN v_baja IS NOT NULL THEN 'solicitada' END)
      RETURNING id INTO v_o;
    END IF;
    v_r := public._pausa_oferta_aceptar(v_o.id, p_periodo, p_precio, p_baja_solicitud_id, p_consiente);
    IF NOT COALESCE((v_r->>'ok')::boolean, false) THEN
      RAISE EXCEPTION 'sin cambios' USING ERRCODE = 'PR001';
    END IF;
  EXCEPTION WHEN SQLSTATE 'PR001' THEN
    NULL;  -- se deshacen las escrituras del bloque; la respuesta explica el motivo
  END;
  RETURN v_r;
END;
$function$;
REVOKE ALL ON FUNCTION public.accept_my_pausa_alternativa_baja(uuid, date, numeric, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_my_pausa_alternativa_baja(uuid, date, numeric, uuid, boolean) TO authenticated;
