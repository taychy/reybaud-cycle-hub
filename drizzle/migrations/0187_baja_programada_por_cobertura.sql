-- BAJA DE ESCUELA CON COBERTURA PAGA — PENDIENTE DE APLICAR (no ejecutada en producción).
-- Regla: si al aprobar la baja hay un plan vigente con acceso a la escuela ya abonado (o bonificado), el alumno
-- conserva estado, grupo y acceso hasta el último día cubierto inclusive (Buenos Aires) y la baja se hace efectiva al día
-- siguiente. Sin cobertura, la baja es inmediata como hasta ahora. Orden de salida: ver
-- baja_programada_por_cobertura_ACTIVACION.md. Reversión: baja_programada_por_cobertura_rollback.sql.

ALTER TABLE public.bajas_solicitudes
  ADD COLUMN IF NOT EXISTS cobertura_hasta date,
  ADD COLUMN IF NOT EXISTS efectiva_desde date,
  ADD COLUMN IF NOT EXISTS finalizada_at timestamptz;
COMMENT ON COLUMN public.bajas_solicitudes.cobertura_hasta IS 'Último día con cobertura abonada al aprobar la baja (inclusive).';
COMMENT ON COLUMN public.bajas_solicitudes.efectiva_desde IS 'Primer día en que el alumno queda inactivo (Buenos Aires).';
COMMENT ON COLUMN public.bajas_solicitudes.finalizada_at IS 'Momento en que la baja se hizo efectiva.';

ALTER TABLE public.bajas_solicitudes DROP CONSTRAINT IF EXISTS bajas_solicitudes_estado_check;
ALTER TABLE public.bajas_solicitudes ADD CONSTRAINT bajas_solicitudes_estado_check
  CHECK (estado = ANY (ARRAY['solicitada','programada','confirmada','evitada','cancelada_por_alumno']));
-- Una sola baja programada por alumno.
CREATE UNIQUE INDEX IF NOT EXISTS uq_bajas_solicitudes_programada
  ON public.bajas_solicitudes (alumno_id) WHERE estado = 'programada';

CREATE OR REPLACE FUNCTION public._baja_hoy() RETURNS date
LANGUAGE sql STABLE SET search_path TO 'public' AS
$$ SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date $$;

-- Último día cubierto por un plan YA PAGO (o bonificado) que da acceso a la escuela: entrenamientos o comunidad.
-- Vale para mensualidades y también para un plan no mensual con vencimiento (pago único), varios planes y períodos.
-- No cuentan: impagos, pagos informados sin validar, cancelados, planes de prueba, planes sin acceso de escuela,
-- bonos/packs de clases (extras) ni planes en cuotas (una cuota paga no acredita el plan completo: quedan a revisión manual).
CREATE OR REPLACE FUNCTION public._baja_cobertura_hasta(p_alumno_id uuid, p_hoy date)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT max(s.fecha_fin)
  FROM public.suscripciones s
  JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = p_alumno_id
    AND s.cancelada_at IS NULL
    AND s.estado IN ('activa','pendiente','pago_pendiente','acceso_pausado','pausa')
    AND s.fecha_fin IS NOT NULL AND s.fecha_fin >= p_hoy
    AND p.nombre !~* '\mtest\M'
    AND (COALESCE(p.acceso_entrenamientos, false) OR COALESCE(p.acceso_whatsapp, false))
    AND COALESCE(p.tipo_consumo, 'mensual') = 'mensual'
    AND COALESCE(p.cuotas_cantidad, 1) <= 1
    AND (public.is_subscription_paid(s.id)
         OR COALESCE(public.obligacion_saldo_pendiente('suscripcion', s.id), 1) <= 0.01)
$$;

-- Hace efectiva la baja (misma lógica que la baja inmediata histórica). Solo uso interno.
CREATE OR REPLACE FUNCTION public._baja_aplicar_efectiva(p_solicitud_id uuid, p_fecha date, p_actor uuid, p_rol text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_sol record; v_motivo_label text;
BEGIN
  SELECT bs.* INTO v_sol FROM public.bajas_solicitudes bs WHERE bs.id = p_solicitud_id FOR UPDATE;
  IF v_sol IS NULL OR v_sol.estado NOT IN ('solicitada','programada') THEN RETURN; END IF;
  v_motivo_label := 'Baja del alumno — ' || v_sol.motivo;

  -- La baja no borra deudas previas: los períodos ya terminados no se cancelan. Se cierran con su semántica
  -- habitual (pago o bonificado = finalizada; impago = vencida, la deuda se conserva). Un pago informado y
  -- todavía en verificación no se toca acá.
  PERFORM set_config('app.sub_internal', 'on', true);
  UPDATE public.suscripciones s
  SET estado = CASE WHEN public.is_subscription_paid(s.id)
                      OR COALESCE(public.obligacion_saldo_pendiente('suscripcion', s.id), 1) <= 0.01
                    THEN 'finalizada' ELSE 'vencida' END,
      auto_renovacion = false, auto_cobro_activo = false, updated_at = now()
  FROM public.planes p
  WHERE p.id = s.plan_id AND s.alumno_id = v_sol.alumno_id AND s.cancelada_at IS NULL
    AND s.estado IN ('activa','pendiente','pago_pendiente','acceso_pausado')
    AND s.fecha_fin IS NOT NULL AND s.fecha_fin < p_fecha AND COALESCE(p.categoria, '') <> 'pausa';

  -- Lo vigente o futuro se cancela como siempre (ya no hay plan desde la fecha de baja).
  UPDATE public.suscripciones s
  SET estado = 'cancelada', cancelada_at = now(), cancelada_motivo = v_motivo_label,
      auto_renovacion = false, auto_cobro_activo = false, updated_at = now()
  WHERE s.alumno_id = v_sol.alumno_id AND s.cancelada_at IS NULL
    AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa');

  UPDATE public.alumnos a
  SET estado = CASE WHEN a.estado = 'bloqueado' THEN a.estado ELSE 'inactivo' END,
      grupo = 'Sin grupo'::grupo_ciclismo,
      fecha_baja = p_fecha, motivo_baja = v_sol.motivo, baja_solicitud_id = v_sol.id,
      baja_confirmada_por_user_id = COALESCE(p_actor, v_sol.confirmada_por_user_id),
      pause_motivo = NULL, pause_fecha_estimada_retorno = NULL, updated_at = now()
  WHERE a.id = v_sol.alumno_id;

  UPDATE public.bajas_solicitudes bs
  SET estado = 'confirmada', confirmada_at = COALESCE(bs.confirmada_at, now()),
      efectiva_desde = COALESCE(bs.efectiva_desde, p_fecha), finalizada_at = now(), updated_at = now()
  WHERE bs.id = p_solicitud_id;

  UPDATE public.tareas t
  SET estado = 'hecha', cerrada_at = now(), nota_cierre = COALESCE(t.nota_cierre, 'Baja confirmada')
  WHERE t.origen = 'baja_solicitada' AND t.entidad_id = p_solicitud_id::text
    AND t.estado IN ('pendiente','en_curso','pospuesta');

  INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
  VALUES (p_actor, CASE WHEN p_actor IS NOT NULL THEN auth.email() END, p_rol, 'baja_alumno_confirmada',
    'alumno', v_sol.alumno_id::text,
    jsonb_build_object('solicitud_id', v_sol.id, 'motivo', v_sol.motivo, 'origen_solicitud', v_sol.origen,
      'efectiva_desde', p_fecha, 'cobertura_hasta', v_sol.cobertura_hasta, 'programada', v_sol.estado = 'programada'));
END $$;

-- Aprobación: misma firma y permisos. Con cobertura paga programa la baja; sin cobertura es inmediata.
CREATE OR REPLACE FUNCTION public.confirm_baja_alumno(p_solicitud_id uuid, p_notas text DEFAULT NULL::text, p_email_notificar boolean DEFAULT true)
RETURNS TABLE(alumno_id uuid, mp_preapproval_ids text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_sol record; v_preapprovals text[]; v_hoy date := public._baja_hoy(); v_cob date;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.is_super_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Solo admin puede confirmar bajas';
  END IF;

  SELECT bs.* INTO v_sol FROM public.bajas_solicitudes bs WHERE bs.id = p_solicitud_id FOR UPDATE;
  IF v_sol IS NULL THEN RAISE EXCEPTION 'Solicitud no encontrada'; END IF;
  IF v_sol.estado <> 'solicitada' THEN
    RAISE EXCEPTION 'La solicitud ya no está pendiente (estado: %)', v_sol.estado;
  END IF;

  -- Autorizaciones de Mercado Pago a cancelar por el circuito existente (siempre, de inmediato).
  SELECT COALESCE(array_agg(DISTINCT s.mp_preapproval_id), ARRAY[]::text[]) INTO v_preapprovals
  FROM public.suscripciones s
  WHERE s.alumno_id = v_sol.alumno_id AND s.cancelada_at IS NULL AND s.mp_preapproval_id IS NOT NULL
    AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa');

  UPDATE public.bajas_solicitudes bs
  SET confirmada_at = now(), confirmada_por_user_id = auth.uid(), confirmada_notas = p_notas,
      email_notificado = p_email_notificar, updated_at = now()
  WHERE bs.id = p_solicitud_id;

  v_cob := public._baja_cobertura_hasta(v_sol.alumno_id, v_hoy);

  IF v_cob IS NULL THEN
    PERFORM public._baja_aplicar_efectiva(p_solicitud_id, v_hoy, auth.uid(), 'admin');
  ELSE
    -- Se corta la renovación y el cobro futuro ya; el plan pago sigue sin cancelarse hasta su último día.
    UPDATE public.suscripciones s
    SET auto_renovacion = false, auto_cobro_activo = false, updated_at = now()
    WHERE s.alumno_id = v_sol.alumno_id AND s.cancelada_at IS NULL
      AND (COALESCE(s.auto_renovacion, false) OR COALESCE(s.auto_cobro_activo, false));

    -- Cargos futuros impagos (posteriores a la cobertura): no se cobran.
    UPDATE public.suscripciones s
    SET estado = 'cancelada', cancelada_at = now(), cancelada_motivo = 'Baja del alumno — ' || v_sol.motivo,
        updated_at = now()
    WHERE s.alumno_id = v_sol.alumno_id AND s.cancelada_at IS NULL
      AND s.estado IN ('pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado')
      AND s.fecha_inicio > v_cob
      AND NOT public.is_subscription_paid(s.id);

    UPDATE public.bajas_solicitudes bs
    SET estado = 'programada', cobertura_hasta = v_cob, efectiva_desde = v_cob + 1, updated_at = now()
    WHERE bs.id = p_solicitud_id;

    UPDATE public.tareas t
    SET estado = 'hecha', cerrada_at = now(),
        nota_cierre = COALESCE(t.nota_cierre, 'Baja aprobada: efectiva desde ' || to_char(v_cob + 1, 'DD/MM/YYYY'))
    WHERE t.origen = 'baja_solicitada' AND t.entidad_id = p_solicitud_id::text
      AND t.estado IN ('pendiente','en_curso','pospuesta');

    INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
    VALUES (auth.uid(), auth.email(), 'admin', 'baja_alumno_programada', 'alumno', v_sol.alumno_id::text,
      jsonb_build_object('solicitud_id', v_sol.id, 'motivo', v_sol.motivo, 'origen_solicitud', v_sol.origen,
        'cobertura_hasta', v_cob, 'efectiva_desde', v_cob + 1,
        'preapprovals_a_cancelar', v_preapprovals, 'email_notificar', p_email_notificar));
  END IF;

  alumno_id := v_sol.alumno_id;
  mp_preapproval_ids := v_preapprovals;
  RETURN NEXT;
END $function$;

-- Finalización diaria e idempotente. Nunca corta acceso pago: si apareció cobertura nueva, reprograma.
CREATE OR REPLACE FUNCTION public.finalizar_bajas_programadas(p_hoy date DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_hoy date := COALESCE(p_hoy, public._baja_hoy()); r record; v_cob date; n integer := 0;
BEGIN
  FOR r IN
    SELECT bs.id, bs.alumno_id, bs.efectiva_desde FROM public.bajas_solicitudes bs
    WHERE bs.estado = 'programada' AND bs.efectiva_desde IS NOT NULL AND bs.efectiva_desde <= v_hoy
    ORDER BY bs.efectiva_desde, bs.id
    FOR UPDATE SKIP LOCKED
  LOOP
    v_cob := public._baja_cobertura_hasta(r.alumno_id, v_hoy);
    IF v_cob IS NOT NULL THEN
      UPDATE public.bajas_solicitudes bs
      SET cobertura_hasta = v_cob, efectiva_desde = v_cob + 1, updated_at = now() WHERE bs.id = r.id;
      INSERT INTO public.audit_log (user_role, action, entity_type, entity_id, details)
      VALUES ('sistema', 'baja_alumno_reprogramada', 'alumno', r.alumno_id::text,
        jsonb_build_object('solicitud_id', r.id, 'cobertura_hasta', v_cob, 'efectiva_desde', v_cob + 1));
      CONTINUE;
    END IF;

    PERFORM public._baja_aplicar_efectiva(r.id, r.efectiva_desde, NULL, 'sistema');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Sin altas automáticas mientras hay una baja programada o ya efectiva (aunque un proceso reintente).
CREATE OR REPLACE FUNCTION public.tg_suscripcion_sin_renovacion_con_baja()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF COALESCE(NEW.origen_registro, '') = 'renovacion_pendiente' AND (
       EXISTS (SELECT 1 FROM public.bajas_solicitudes bs WHERE bs.alumno_id = NEW.alumno_id AND bs.estado = 'programada')
       OR EXISTS (SELECT 1 FROM public.alumnos a WHERE a.id = NEW.alumno_id AND a.estado = 'inactivo' AND a.baja_solicitud_id IS NOT NULL)
     ) THEN
    RAISE EXCEPTION 'BAJA_APROBADA: no se renueva automáticamente a un alumno con baja aprobada';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_suscripcion_sin_renovacion_con_baja ON public.suscripciones;
CREATE TRIGGER trg_suscripcion_sin_renovacion_con_baja BEFORE INSERT ON public.suscripciones
  FOR EACH ROW EXECUTE FUNCTION public.tg_suscripcion_sin_renovacion_con_baja();

-- Bloqueo en origen del cobro automático: con la baja aprobada (programada) ningún proceso, pantalla vieja ni aviso
-- tardío de Mercado Pago puede volver a encender la renovación o el cobro; tampoco sobre un plan cancelado por la
-- baja. No rechaza la operación (el resto del registro se guarda): solo deja ambos indicadores apagados.
-- Un alta posterior a la baja efectiva es un plan nuevo y no se toca.
CREATE OR REPLACE FUNCTION public.tg_suscripcion_sin_autocobro_con_baja()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF (COALESCE(NEW.auto_renovacion, false) OR COALESCE(NEW.auto_cobro_activo, false)) AND (
       (NEW.cancelada_at IS NOT NULL AND COALESCE(NEW.cancelada_motivo, '') ~ '^(Baja del alumno|baja_alumno_auto)')
       OR EXISTS (SELECT 1 FROM public.bajas_solicitudes bs WHERE bs.alumno_id = NEW.alumno_id AND bs.estado = 'programada')
     ) THEN
    NEW.auto_renovacion := false;
    NEW.auto_cobro_activo := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_suscripcion_sin_autocobro_con_baja ON public.suscripciones;
CREATE TRIGGER trg_suscripcion_sin_autocobro_con_baja BEFORE INSERT OR UPDATE OF auto_renovacion, auto_cobro_activo ON public.suscripciones
  FOR EACH ROW EXECUTE FUNCTION public.tg_suscripcion_sin_autocobro_con_baja();

-- Solicitud del alumno/admin: si ya hay una baja programada, no se duplica.
CREATE OR REPLACE FUNCTION public.request_baja_alumno(p_alumno_id uuid, p_motivo text, p_motivo_otro_detalle text DEFAULT NULL::text, p_comentario text DEFAULT NULL::text, p_origen text DEFAULT 'alumno'::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_id uuid; v_is_admin boolean; v_is_owner boolean; v_snapshot jsonb;
BEGIN
  IF p_motivo IS NULL OR p_motivo = '' THEN RAISE EXCEPTION 'Motivo obligatorio'; END IF;
  IF p_motivo NOT IN ('economico','horarios','lesion_salud','viaje_vacaciones','cambio_actividad','disconforme_servicio','otro') THEN
    RAISE EXCEPTION 'Motivo inválido: %', p_motivo;
  END IF;
  IF p_origen NOT IN ('alumno','admin') THEN RAISE EXCEPTION 'Origen inválido'; END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  SELECT EXISTS (SELECT 1 FROM public.alumnos a WHERE a.id = p_alumno_id AND lower(a.email) = lower(auth.email())) INTO v_is_owner;
  IF NOT (v_is_admin OR v_is_owner) THEN RAISE EXCEPTION 'No autorizado'; END IF;

  -- Si ya hay una abierta o una baja aprobada y programada, devolverla
  SELECT id INTO v_id FROM public.bajas_solicitudes
  WHERE alumno_id = p_alumno_id AND estado IN ('solicitada','programada')
  ORDER BY (estado = 'programada') DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  v_snapshot := public.build_baja_snapshot(p_alumno_id);
  INSERT INTO public.bajas_solicitudes (alumno_id, origen, solicitada_por_user_id, motivo, motivo_otro_detalle, comentario, snapshot)
  VALUES (p_alumno_id, CASE WHEN v_is_admin AND p_origen = 'admin' THEN 'admin' ELSE 'alumno' END,
    auth.uid(), p_motivo, p_motivo_otro_detalle, p_comentario, v_snapshot)
  RETURNING id INTO v_id;
  RETURN v_id;
END $function$;

-- Baja directa de administración: misma regla de cobertura (pasa por confirm_baja_alumno).
CREATE OR REPLACE FUNCTION public.dar_baja_directa(p_alumno_id uuid, p_motivo text, p_motivo_otro_detalle text DEFAULT NULL::text, p_comentario text DEFAULT NULL::text, p_notas text DEFAULT NULL::text, p_email_notificar boolean DEFAULT true)
RETURNS TABLE(solicitud_id uuid, alumno_id uuid, mp_preapproval_ids text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_solicitud_id uuid; v_existing_id uuid; v_snap jsonb; v_result record; v_prog date;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.is_super_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Solo admin puede dar baja directa';
  END IF;

  SELECT bs.efectiva_desde INTO v_prog FROM public.bajas_solicitudes bs
  WHERE bs.alumno_id = p_alumno_id AND bs.estado = 'programada' LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'El alumno ya tiene una baja aprobada, efectiva desde el %', to_char(v_prog, 'DD/MM/YYYY');
  END IF;

  SELECT bs.id INTO v_existing_id FROM public.bajas_solicitudes bs
  WHERE bs.alumno_id = p_alumno_id AND bs.estado = 'solicitada' LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    v_solicitud_id := v_existing_id;
  ELSE
    SELECT jsonb_build_object(
      'planes_activos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', s.id, 'plan_nombre', pl.nombre, 'estado', s.estado,
          'fecha_fin', s.fecha_fin, 'auto_renovacion', s.auto_renovacion))
        FROM public.suscripciones s LEFT JOIN public.planes pl ON pl.id = s.plan_id
        WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL
          AND s.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa')
      ), '[]'::jsonb),
      'origen_admin_directa', true
    ) INTO v_snap;

    INSERT INTO public.bajas_solicitudes AS bs (alumno_id, origen, solicitada_por_user_id, motivo, motivo_otro_detalle, comentario, estado, snapshot)
    VALUES (p_alumno_id, 'admin_directa', auth.uid(), COALESCE(p_motivo,'otro'), p_motivo_otro_detalle, p_comentario, 'solicitada', v_snap)
    RETURNING bs.id INTO v_solicitud_id;
  END IF;

  SELECT c.alumno_id, c.mp_preapproval_ids INTO v_result
  FROM public.confirm_baja_alumno(v_solicitud_id, p_notas, p_email_notificar) c;

  solicitud_id := v_solicitud_id;
  alumno_id := v_result.alumno_id;
  mp_preapproval_ids := v_result.mp_preapproval_ids;
  RETURN NEXT;
END $function$;

-- Retención: administración también puede dejar sin efecto una baja programada antes de su fecha.
-- No reactiva renovación ni cobros: eso queda como decisión explícita de administración.
CREATE OR REPLACE FUNCTION public.marcar_baja_evitada(p_solicitud_id uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_prev text; v_alumno uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Solo admin'; END IF;
  IF p_motivo IS NULL OR length(trim(p_motivo)) < 3 THEN RAISE EXCEPTION 'Motivo requerido'; END IF;

  SELECT bs.estado, bs.alumno_id INTO v_prev, v_alumno FROM public.bajas_solicitudes bs
  WHERE bs.id = p_solicitud_id AND bs.estado IN ('solicitada','programada') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud no encontrada o ya cerrada'; END IF;

  UPDATE public.bajas_solicitudes
  SET estado = 'evitada', evitada_at = now(), evitada_motivo = p_motivo, evitada_por_user_id = auth.uid(), updated_at = now()
  WHERE id = p_solicitud_id;

  UPDATE public.tareas
  SET estado = 'hecha', cerrada_at = now(), nota_cierre = COALESCE(nota_cierre, 'Alumno retenido: ' || p_motivo)
  WHERE origen = 'baja_solicitada' AND entidad_id = p_solicitud_id::text AND estado IN ('pendiente','en_curso','pospuesta');

  IF v_prev = 'programada' THEN
    INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
    VALUES (auth.uid(), auth.email(), 'admin', 'baja_alumno_programada_anulada', 'alumno', v_alumno::text,
      jsonb_build_object('solicitud_id', p_solicitud_id, 'motivo', p_motivo));
  END IF;
END $function$;

-- Funciones internas: sin acceso para visitantes ni usuarios.
REVOKE ALL ON FUNCTION public._baja_hoy() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._baja_cobertura_hasta(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._baja_aplicar_efectiva(uuid, date, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalizar_bajas_programadas(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_suscripcion_sin_renovacion_con_baja() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_suscripcion_sin_autocobro_con_baja() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalizar_bajas_programadas(date) TO service_role;

-- Tarea diaria solo-SQL: 03:05 UTC = 00:05 de Buenos Aires. Idempotente; un día perdido se recupera al siguiente.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'finalizar-bajas-programadas-daily';
    PERFORM cron.schedule('finalizar-bajas-programadas-daily', '5 3 * * *', 'SELECT public.finalizar_bajas_programadas()');
  END IF;
END $$;
