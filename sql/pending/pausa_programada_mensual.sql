-- Pausa mensual programada (mes calendario siguiente) y efectos de pausa solo desde su comienzo.
-- Solo funciones: sin DML sobre datos existentes.

-- Día de hoy en Argentina para las reglas de pausa.
CREATE OR REPLACE FUNCTION public._pausa_hoy() RETURNS date
LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$ SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date $function$;

-- 1) Efectos de una pausa: cancela las cuotas operativas de grupal/pista/asesoría que se superponen
--    con la pausa (nunca períodos anteriores) y deja al alumno en pausa. Marca única por pausa.
CREATE OR REPLACE FUNCTION public._pausa_aplicar_efectos(p_sub_id uuid, p_alumno_id uuid, p_ini date, p_fin date, p_origen text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_operational text[] := ARRAY['activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado'];
  v_prev text;
BEGIN
  v_prev := current_setting('app.sub_internal', true);
  PERFORM set_config('app.sub_internal', 'on', true);

  UPDATE public.suscripciones s
  SET cancelada_at = COALESCE(s.cancelada_at, now()),
      cancelada_motivo = COALESCE(s.cancelada_motivo, 'Pausa activada — acceso hasta fin de período'),
      auto_renovacion = false,
      updated_at = now()
  FROM public.planes p
  WHERE p.id = s.plan_id
    AND s.alumno_id = p_alumno_id
    AND s.id <> p_sub_id
    AND s.estado = ANY(v_operational)
    AND s.cancelada_at IS NULL
    AND p.categoria IN ('grupal','pista','asesoria')
    AND (s.fecha_fin IS NULL OR p_ini IS NULL OR s.fecha_fin >= p_ini);

  PERFORM set_config('app.sub_internal', COALESCE(v_prev, ''), true);

  UPDATE public.alumnos
  SET estado = 'vacaciones',
      pause_fecha_estimada_retorno = COALESCE(p_fin, pause_fecha_estimada_retorno),
      pause_motivo = COALESCE(pause_motivo, 'Pausa solicitada — máx 2 meses'),
      updated_at = now()
  WHERE id = p_alumno_id;

  IF NOT EXISTS (SELECT 1 FROM public.audit_log al
                  WHERE al.action = 'pausa_efectos_inicio' AND al.entity_type = 'suscripciones' AND al.entity_id = p_sub_id::text) THEN
    INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
    VALUES (auth.uid(), 'system', 'pausa_efectos_inicio', 'suscripciones', p_sub_id::text,
            jsonb_build_object('alumno_id', p_alumno_id, 'fecha_inicio', p_ini, 'fecha_fin', p_fin, 'origen', p_origen));
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public._pausa_aplicar_efectos(uuid, uuid, date, date, text) FROM PUBLIC, anon, authenticated;

-- 2) Disparador: una pausa futura (pendiente o ya paga) no altera nada antes de su comienzo.
CREATE OR REPLACE FUNCTION public.apply_pausa_side_effects()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_categoria text;
  v_operational text[] := ARRAY['activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado'];
  v_hoy_ar date := public._pausa_hoy();
BEGIN
  IF NOT (NEW.estado = ANY(v_operational)) THEN
    RETURN NEW;
  END IF;
  IF NEW.cancelada_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT categoria INTO v_categoria FROM public.planes WHERE id = NEW.plan_id;
  IF v_categoria IS DISTINCT FROM 'pausa' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.estado = NEW.estado AND OLD.fecha_fin = NEW.fecha_fin AND OLD.cancelada_at IS NOT DISTINCT FROM NEW.cancelada_at THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Pausa que todavía no empezó (día de Argentina): sin efectos hasta su comienzo.
  -- Excepción: la pausa inmediata se crea con la fecha UTC del servidor, que de noche ya es el día siguiente.
  IF NEW.fecha_inicio IS NOT NULL AND NEW.fecha_inicio > v_hoy_ar
     AND NOT (TG_OP = 'INSERT' AND NEW.fecha_inicio <= CURRENT_DATE
              AND COALESCE(NEW.notas, '') NOT LIKE '%PAUSA_PROGRAMADA%') THEN
    RETURN NEW;
  END IF;

  PERFORM public._pausa_aplicar_efectos(NEW.id, NEW.alumno_id, NEW.fecha_inicio, NEW.fecha_fin, 'trigger');
  RETURN NEW;
END;
$function$;

-- 3) Comienzo de las pausas programadas (la corre el proceso diario de pausas, una vez por pausa).
CREATE OR REPLACE FUNCTION public.aplicar_pausas_iniciadas()
RETURNS TABLE(sub_id uuid, alu_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_hoy date := public._pausa_hoy();
BEGIN
  FOR r IN
    SELECT s.id, s.alumno_id, s.fecha_inicio, s.fecha_fin
    FROM public.suscripciones s
    JOIN public.planes p ON p.id = s.plan_id
    JOIN public.alumnos a ON a.id = s.alumno_id
    WHERE p.categoria = 'pausa'
      AND s.cancelada_at IS NULL
      AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','conciliado')
      AND s.fecha_inicio <= v_hoy AND s.fecha_fin >= v_hoy
      AND s.fecha_inicio >= v_hoy - 7
      AND a.estado <> 'inactivo'
      AND NOT EXISTS (SELECT 1 FROM public.bajas_solicitudes b
                       WHERE b.alumno_id = s.alumno_id AND b.estado IN ('solicitada','programada'))
      AND NOT EXISTS (SELECT 1 FROM public.audit_log al
                       WHERE al.action = 'pausa_efectos_inicio' AND al.entity_type = 'suscripciones' AND al.entity_id = s.id::text)
    ORDER BY s.fecha_inicio, s.id
    FOR UPDATE OF s
  LOOP
    PERFORM public._pausa_aplicar_efectos(r.id, r.alumno_id, r.fecha_inicio, r.fecha_fin, 'inicio_programado');
    sub_id := r.id; alu_id := r.alumno_id;
    RETURN NEXT;
  END LOOP;
END;
$function$;
REVOKE ALL ON FUNCTION public.aplicar_pausas_iniciadas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_pausas_iniciadas() TO service_role;

-- 4) Vencimiento: si otra pausa ya cubre hoy (pausas consecutivas), el alumno sigue en pausa y no se avisa.
CREATE OR REPLACE FUNCTION public.expire_overdue_pausas()
RETURNS TABLE(suscripcion_id uuid, alumno_id uuid, alumno_email text, alumno_nombre text, fecha_fin date)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  WITH expired AS (
    SELECT s.id AS sub_id, s.alumno_id, s.fecha_fin,
           EXISTS (
             SELECT 1 FROM public.suscripciones n
             JOIN public.planes np ON np.id = n.plan_id
             WHERE n.alumno_id = s.alumno_id AND n.id <> s.id
               AND np.categoria = 'pausa' AND n.cancelada_at IS NULL
               AND n.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','conciliado')
               AND n.fecha_inicio <= public._pausa_hoy() AND n.fecha_fin >= public._pausa_hoy()
           ) AS sigue
    FROM public.suscripciones s
    JOIN public.planes p ON p.id = s.plan_id
    WHERE p.categoria = 'pausa'
      AND s.cancelada_at IS NULL
      AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado')
      AND s.fecha_fin < public._pausa_hoy()
  ),
  upd_sub AS (
    UPDATE public.suscripciones s
    SET estado = 'vencida',
        cancelada_at = now(),
        cancelada_motivo = 'Pausa vencida (>2 meses sin reactivación)',
        auto_renovacion = false,
        updated_at = now()
    FROM expired e
    WHERE s.id = e.sub_id
    RETURNING s.id, s.alumno_id, s.fecha_fin
  ),
  upd_alu AS (
    UPDATE public.alumnos a
    SET estado = 'inactivo',
        pause_fecha_estimada_retorno = NULL,
        pause_motivo = NULL,
        updated_at = now()
    FROM upd_sub
    JOIN expired e ON e.sub_id = upd_sub.id
    WHERE a.id = upd_sub.alumno_id
      AND a.estado = 'vacaciones'
      AND NOT e.sigue
    RETURNING a.id, a.email, a.nombre
  )
  SELECT us.id, us.alumno_id, ua.email, ua.nombre, us.fecha_fin
  FROM upd_sub us
  JOIN expired e ON e.sub_id = us.id
  LEFT JOIN upd_alu ua ON ua.id = us.alumno_id
  WHERE NOT e.sigue;
END;
$function$;

-- 5) Programar la pausa del mes calendario siguiente. Solo administración. Sin pago, débito ni aviso.
--    p_confirmar=false devuelve la vista previa sin escribir.
CREATE OR REPLACE FUNCTION public.admin_programar_pausa_mensual(
  p_alumno_id uuid, p_periodo date DEFAULT NULL, p_precio_esperado numeric DEFAULT NULL, p_confirmar boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_vig text[] := ARRAY['activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','conciliado'];
  v_hoy date := public._pausa_hoy();
  v_ini date := (date_trunc('month', v_hoy) + interval '1 month')::date;
  v_fin date := (date_trunc('month', v_hoy) + interval '2 month - 1 day')::date;
  v_alu record; v_plan record; v_conf record; v_ret record;
  v_precio numeric; v_bloqueo text; v_detalle text; v_base jsonb; v_id uuid; v_notas text;
BEGIN
  IF v_actor IS NULL OR NOT (public.has_role(v_actor, 'admin'::app_role) OR public.is_super_admin(v_actor)) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  IF p_alumno_id IS NULL THEN RAISE EXCEPTION 'Alumno requerido'; END IF;

  IF p_confirmar THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || p_alumno_id::text, 0));
  END IF;

  SELECT a.id, a.nombre, a.apellido, a.estado INTO v_alu FROM public.alumnos a WHERE a.id = p_alumno_id;
  IF v_alu.id IS NULL THEN RAISE EXCEPTION 'Alumno inexistente'; END IF;

  SELECT p.id, p.nombre, COALESCE(p.precio, 0) AS precio, COALESCE(p.moneda, 'ARS') AS moneda INTO v_plan
  FROM public.planes p WHERE p.categoria = 'pausa' AND p.activo IS NOT FALSE
  ORDER BY p.created_at ASC LIMIT 1;
  IF v_plan.id IS NULL THEN RAISE EXCEPTION 'No hay plan de categoría "pausa" configurado.'; END IF;

  -- Precio vigente para el período (misma regla que la renovación mensual).
  SELECT h.precio_nuevo INTO v_precio FROM public.precio_historial h
  WHERE h.plan_id = v_plan.id AND h.fecha_vigencia <= v_ini
  ORDER BY h.fecha_vigencia DESC, h.fecha_cambio DESC LIMIT 1;
  v_precio := COALESCE(v_precio, v_plan.precio);

  -- Plan de retorno: última actividad real antes de la pausa (informativo; no se modifica).
  SELECT p.id, p.nombre INTO v_ret
  FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = p_alumno_id AND p.categoria IN ('grupal','pista')
    AND COALESCE(p.es_programa_cerrado, false) = false
    AND s.estado <> 'cancelada' AND s.fecha_inicio < v_ini
  ORDER BY s.fecha_fin DESC NULLS LAST, (p.categoria = 'grupal') DESC, s.created_at DESC LIMIT 1;

  v_base := jsonb_build_object(
    'alumno', btrim(COALESCE(v_alu.nombre, '') || ' ' || COALESCE(v_alu.apellido, '')),
    'periodo_inicio', v_ini, 'periodo_fin', v_fin,
    'plan_pausa', v_plan.nombre, 'precio', v_precio, 'moneda', v_plan.moneda,
    'plan_retorno', CASE WHEN v_ret.id IS NULL THEN NULL ELSE jsonb_build_object('id', v_ret.id, 'nombre', v_ret.nombre) END);

  -- Algo ya cubre ese mes: una pausa (idempotente) u otra cuota (bloqueo).
  SELECT s.id, s.estado, p.nombre, p.categoria INTO v_conf
  FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL AND s.estado = ANY(v_vig)
    AND (s.fecha_inicio IS NULL OR s.fecha_inicio <= v_fin)
    AND (s.fecha_fin IS NULL OR s.fecha_fin >= v_ini)
  ORDER BY (p.categoria = 'pausa') DESC, s.created_at LIMIT 1;

  IF v_conf.id IS NOT NULL AND v_conf.categoria = 'pausa' THEN
    RETURN v_base || jsonb_build_object('ok', true, 'ya_programada', true, 'creada', false,
      'suscripcion_id', v_conf.id, 'estado', v_conf.estado);
  END IF;

  IF v_conf.id IS NOT NULL THEN
    v_bloqueo := 'cuota_existente'; v_detalle := v_conf.nombre;
  ELSIF v_alu.estado = 'inactivo' THEN
    v_bloqueo := 'alumno_inactivo';
  ELSIF EXISTS (SELECT 1 FROM public.bajas_solicitudes b WHERE b.alumno_id = p_alumno_id AND b.estado IN ('solicitada','programada')) THEN
    v_bloqueo := 'baja';
  ELSIF EXISTS (SELECT 1 FROM public.suscripciones s WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL
                  AND s.estado = ANY(v_vig) AND COALESCE(s.auto_cobro_activo, false)) THEN
    v_bloqueo := 'cobro_automatico';
  ELSIF (SELECT count(DISTINCT m) FROM generate_series(1, 2) m
          WHERE EXISTS (SELECT 1 FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
                         WHERE s.alumno_id = p_alumno_id AND p.categoria = 'pausa' AND s.estado <> 'cancelada'
                           AND s.fecha_inicio <= (v_ini - make_interval(months => m) + interval '1 month - 1 day')::date
                           AND s.fecha_fin >= (v_ini - make_interval(months => m))::date)) = 2 THEN
    v_bloqueo := 'tope_dos_meses';
  END IF;

  IF NOT p_confirmar THEN
    RETURN v_base || jsonb_build_object('ok', v_bloqueo IS NULL, 'preview', true, 'ya_programada', false,
      'bloqueo', v_bloqueo, 'detalle', v_detalle);
  END IF;

  IF v_bloqueo IS NOT NULL THEN
    RETURN v_base || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', v_bloqueo, 'detalle', v_detalle);
  END IF;
  IF p_periodo IS DISTINCT FROM v_ini THEN
    RETURN v_base || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'periodo_cambio');
  END IF;
  IF p_precio_esperado IS NULL OR abs(p_precio_esperado - v_precio) > 0.01 THEN
    RETURN v_base || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'precio_cambio');
  END IF;

  v_notas := 'PAUSA_PROGRAMADA' || CASE WHEN v_ret.id IS NULL THEN '' ELSE ' PAUSA_RETORNO_PLAN:' || v_ret.id::text END;

  BEGIN
    INSERT INTO public.suscripciones (alumno_id, plan_id, estado, fecha_inicio, fecha_fin,
      metodo_pago, origen_registro, precio_base, precio_final, auto_renovacion, notas)
    VALUES (p_alumno_id, v_plan.id, 'pendiente', v_ini, v_fin,
      'pendiente', 'cargado_admin', v_precio, v_precio, false, v_notas)
    RETURNING id INTO v_id;
  EXCEPTION WHEN raise_exception THEN
    RETURN v_base || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'conflicto', 'detalle', SQLERRM);
  END;

  INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
  VALUES (v_actor, 'admin', 'pausa_programada', 'suscripciones', v_id::text,
          jsonb_build_object('alumno_id', p_alumno_id, 'fecha_inicio', v_ini, 'fecha_fin', v_fin,
                             'precio', v_precio, 'plan_retorno_id', v_ret.id));

  RETURN v_base || jsonb_build_object('ok', true, 'creada', true, 'ya_programada', false,
    'suscripcion_id', v_id, 'estado', 'pendiente');
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_programar_pausa_mensual(uuid, date, numeric, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_programar_pausa_mensual(uuid, date, numeric, boolean) TO authenticated;
