-- Reversión de baja_programada_por_cobertura.sql. Antes de ejecutarla no debe quedar ninguna baja en estado
-- programada (hacerlas efectivas o dejarlas sin efecto desde administración). Al final se restauran las
-- definiciones previas de las cuatro funciones de baja.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bajas_solicitudes WHERE estado = 'programada') THEN
    RAISE EXCEPTION 'Hay bajas programadas: resolverlas antes de revertir';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'finalizar-bajas-programadas-daily';
  END IF;
END $$;
DROP TRIGGER IF EXISTS trg_suscripcion_sin_autocobro_con_baja ON public.suscripciones;
DROP FUNCTION IF EXISTS public.tg_suscripcion_sin_autocobro_con_baja();
DROP TRIGGER IF EXISTS trg_suscripcion_sin_renovacion_con_baja ON public.suscripciones;
DROP FUNCTION IF EXISTS public.tg_suscripcion_sin_renovacion_con_baja();
DROP FUNCTION IF EXISTS public.finalizar_bajas_programadas(date);
ALTER TABLE public.bajas_solicitudes DROP CONSTRAINT IF EXISTS bajas_solicitudes_estado_check;
ALTER TABLE public.bajas_solicitudes ADD CONSTRAINT bajas_solicitudes_estado_check
  CHECK (estado = ANY (ARRAY['solicitada','confirmada','evitada','cancelada_por_alumno']));
DROP INDEX IF EXISTS public.uq_bajas_solicitudes_programada;
-- Las columnas cobertura_hasta, efectiva_desde y finalizada_at se conservan (historial).


-- Definiciones vigentes en producción al 26/12/2026 (antes del cambio):
CREATE OR REPLACE FUNCTION public.confirm_baja_alumno(p_solicitud_id uuid, p_notas text DEFAULT NULL::text, p_email_notificar boolean DEFAULT true)
 RETURNS TABLE(alumno_id uuid, mp_preapproval_ids text[])
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sol record;
  v_motivo_label text;
  v_preapprovals text[];
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.is_super_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Solo admin puede confirmar bajas';
  END IF;

  SELECT bs.* INTO v_sol FROM public.bajas_solicitudes bs WHERE bs.id = p_solicitud_id FOR UPDATE;
  IF v_sol IS NULL THEN RAISE EXCEPTION 'Solicitud no encontrada'; END IF;
  IF v_sol.estado <> 'solicitada' THEN
    RAISE EXCEPTION 'La solicitud ya no está pendiente (estado: %)', v_sol.estado;
  END IF;

  v_motivo_label := 'Baja del alumno — ' || v_sol.motivo;

  SELECT COALESCE(array_agg(DISTINCT s.mp_preapproval_id), ARRAY[]::text[])
  INTO v_preapprovals
  FROM public.suscripciones s
  WHERE s.alumno_id = v_sol.alumno_id
    AND s.cancelada_at IS NULL
    AND s.mp_preapproval_id IS NOT NULL
    AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa');

  UPDATE public.suscripciones s
  SET estado = 'cancelada',
      cancelada_at = now(),
      cancelada_motivo = v_motivo_label,
      auto_renovacion = false,
      auto_cobro_activo = false,
      updated_at = now()
  WHERE s.alumno_id = v_sol.alumno_id
    AND s.cancelada_at IS NULL
    AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa');

  UPDATE public.alumnos a
  SET estado = 'inactivo',
      grupo = 'Sin grupo'::grupo_ciclismo,
      fecha_baja = CURRENT_DATE,
      motivo_baja = v_sol.motivo,
      baja_solicitud_id = v_sol.id,
      baja_confirmada_por_user_id = auth.uid(),
      pause_motivo = NULL,
      pause_fecha_estimada_retorno = NULL,
      updated_at = now()
  WHERE a.id = v_sol.alumno_id;

  UPDATE public.bajas_solicitudes bs
  SET estado = 'confirmada',
      confirmada_at = now(),
      confirmada_por_user_id = auth.uid(),
      confirmada_notas = p_notas,
      email_notificado = p_email_notificar,
      updated_at = now()
  WHERE bs.id = p_solicitud_id;

  UPDATE public.tareas t
  SET estado = 'hecha', cerrada_at = now(),
      nota_cierre = COALESCE(t.nota_cierre, 'Baja confirmada')
  WHERE t.origen = 'baja_solicitada' AND t.entidad_id = p_solicitud_id::text
    AND t.estado IN ('pendiente','en_curso','pospuesta');

  INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(), auth.email(), 'admin', 'baja_alumno_confirmada',
    'alumno', v_sol.alumno_id::text,
    jsonb_build_object(
      'solicitud_id', v_sol.id,
      'motivo', v_sol.motivo,
      'origen_solicitud', v_sol.origen,
      'preapprovals_a_cancelar', v_preapprovals,
      'email_notificar', p_email_notificar
    )
  );

  alumno_id := v_sol.alumno_id;
  mp_preapproval_ids := v_preapprovals;
  RETURN NEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dar_baja_directa(p_alumno_id uuid, p_motivo text, p_motivo_otro_detalle text DEFAULT NULL::text, p_comentario text DEFAULT NULL::text, p_notas text DEFAULT NULL::text, p_email_notificar boolean DEFAULT true)
 RETURNS TABLE(solicitud_id uuid, alumno_id uuid, mp_preapproval_ids text[])
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_solicitud_id uuid;
  v_existing_id uuid;
  v_snap jsonb;
  v_result record;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.is_super_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Solo admin puede dar baja directa';
  END IF;

  SELECT bs.id INTO v_existing_id
  FROM public.bajas_solicitudes bs
  WHERE bs.alumno_id = p_alumno_id AND bs.estado = 'solicitada'
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    v_solicitud_id := v_existing_id;
  ELSE
    SELECT jsonb_build_object(
      'planes_activos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', s.id,
          'plan_nombre', pl.nombre,
          'estado', s.estado,
          'fecha_fin', s.fecha_fin,
          'auto_renovacion', s.auto_renovacion
        ))
        FROM public.suscripciones s
        LEFT JOIN public.planes pl ON pl.id = s.plan_id
        WHERE s.alumno_id = p_alumno_id
          AND s.cancelada_at IS NULL
          AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa')
      ), '[]'::jsonb),
      'origen_admin_directa', true
    ) INTO v_snap;

    INSERT INTO public.bajas_solicitudes AS bs (
      alumno_id, origen, solicitada_por_user_id, motivo, motivo_otro_detalle, comentario, estado, snapshot
    ) VALUES (
      p_alumno_id, 'admin_directa', auth.uid(),
      COALESCE(p_motivo,'otro'), p_motivo_otro_detalle, p_comentario,
      'solicitada', v_snap
    ) RETURNING bs.id INTO v_solicitud_id;
  END IF;

  SELECT c.alumno_id, c.mp_preapproval_ids INTO v_result
  FROM public.confirm_baja_alumno(v_solicitud_id, p_notas, p_email_notificar) c;

  solicitud_id := v_solicitud_id;
  alumno_id := v_result.alumno_id;
  mp_preapproval_ids := v_result.mp_preapproval_ids;
  RETURN NEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_baja_alumno(p_alumno_id uuid, p_motivo text, p_motivo_otro_detalle text DEFAULT NULL::text, p_comentario text DEFAULT NULL::text, p_origen text DEFAULT 'alumno'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_is_admin boolean;
  v_is_owner boolean;
  v_snapshot jsonb;
BEGIN
  IF p_motivo IS NULL OR p_motivo = '' THEN
    RAISE EXCEPTION 'Motivo obligatorio';
  END IF;
  IF p_motivo NOT IN ('economico','horarios','lesion_salud','viaje_vacaciones','cambio_actividad','disconforme_servicio','otro') THEN
    RAISE EXCEPTION 'Motivo inválido: %', p_motivo;
  END IF;
  IF p_origen NOT IN ('alumno','admin') THEN
    RAISE EXCEPTION 'Origen inválido';
  END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  SELECT EXISTS (
    SELECT 1 FROM public.alumnos a
    WHERE a.id = p_alumno_id AND lower(a.email) = lower(auth.email())
  ) INTO v_is_owner;

  IF NOT (v_is_admin OR v_is_owner) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  -- Si ya hay una solicitada abierta, devolverla
  SELECT id INTO v_id FROM public.bajas_solicitudes
  WHERE alumno_id = p_alumno_id AND estado = 'solicitada' LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  v_snapshot := public.build_baja_snapshot(p_alumno_id);

  INSERT INTO public.bajas_solicitudes (
    alumno_id, origen, solicitada_por_user_id, motivo, motivo_otro_detalle, comentario, snapshot
  ) VALUES (
    p_alumno_id,
    CASE WHEN v_is_admin AND p_origen = 'admin' THEN 'admin' ELSE 'alumno' END,
    auth.uid(),
    p_motivo, p_motivo_otro_detalle, p_comentario, v_snapshot
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.marcar_baja_evitada(p_solicitud_id uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Solo admin';
  END IF;
  IF p_motivo IS NULL OR length(trim(p_motivo)) < 3 THEN
    RAISE EXCEPTION 'Motivo requerido';
  END IF;

  UPDATE public.bajas_solicitudes
  SET estado = 'evitada',
      evitada_at = now(),
      evitada_motivo = p_motivo,
      evitada_por_user_id = auth.uid(),
      updated_at = now()
  WHERE id = p_solicitud_id AND estado = 'solicitada';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitud no encontrada o ya cerrada';
  END IF;

  UPDATE public.tareas
  SET estado = 'hecha', cerrada_at = now(),
      nota_cierre = COALESCE(nota_cierre, 'Alumno retenido: ' || p_motivo)
  WHERE origen = 'baja_solicitada' AND entidad_id = p_solicitud_id::text
    AND estado IN ('pendiente','en_curso','pospuesta');
END;
$function$;

DROP FUNCTION IF EXISTS public._baja_aplicar_efectiva(uuid, date, uuid, text);
DROP FUNCTION IF EXISTS public._baja_cobertura_hasta(uuid, date);
DROP FUNCTION IF EXISTS public._baja_hoy();
