-- Pausa como alternativa a una baja: la baja se reemplaza recién con el pago TOTAL ACREDITADO de la cuota de pausa.
-- Reemplaza funciones de 0207 (solo funciones, columnas nuevas y disparadores; sin DML sobre datos existentes).
--  * Aceptar ya no toca la baja: registra el consentimiento y crea o recupera la única cuota pagable. La baja solicitada
--    o programada sigue vigente y sigue bloqueando la renovación.
--  * Al acreditarse la cuota correcta (Mercado Pago aprobado, pago manual confirmado o conciliado), en la misma
--    transacción y una sola vez: baja 'evitada', tarea cerrada y auditoría.
--  * Pendiente, parcial, en verificación, rechazado o abandonado: la baja no cambia y la pausa no produce efectos.
--  * Empezado el mes sin pago: la cuota impaga se cancela (sin deuda) y la baja sigue su curso.
--  * Pago tardío o baja que cambió: no se reemplaza ni se reactiva nada; queda para revisión de Administración.

ALTER TABLE private.pausa_ofertas
  ADD COLUMN IF NOT EXISTS baja_consentida_at timestamptz,
  ADD COLUMN IF NOT EXISTS baja_consentida_by uuid,
  ADD COLUMN IF NOT EXISTS baja_resultado text,       -- reemplazada | revision | vencida | baja_cambio | baja_cerrada
  ADD COLUMN IF NOT EXISTS baja_resuelta_at timestamptz;
CREATE INDEX IF NOT EXISTS pausa_ofertas_suscripcion_idx ON private.pausa_ofertas (suscripcion_id) WHERE suscripcion_id IS NOT NULL;

-- Pago total acreditado de una cuota, según la evidencia real: conciliada, Mercado Pago aprobado por el total,
-- pago manual confirmado (is_subscription_paid) o imputaciones que cubren el importe. Nunca pendiente ni en verificación.
CREATE OR REPLACE FUNCTION public._pausa_cuota_acreditada(p_sub_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.suscripciones s
    CROSS JOIN LATERAL (SELECT COALESCE(s.precio_final, s.precio_base, 0) AS monto,
                               COALESCE((SELECT sum(m.amount) FROM public.mp_account_movements m
                                          WHERE m.suscripcion_id = s.id AND m.status = 'approved' AND m.direccion = 'ingreso'), 0) AS mp,
                               public.obligacion_imputado('suscripcion', s.id) AS imp) x
    WHERE s.id = p_sub_id AND s.estado IN ('activa','finalizada','conciliado')
      AND (s.estado = 'conciliado'
           OR (x.mp > 0 AND x.mp + x.imp >= x.monto - 0.01)
           OR (x.mp = 0 AND public.is_subscription_paid(s.id))
           OR (x.monto > 0 AND x.imp >= x.monto - 0.01)))
$function$;
REVOKE ALL ON FUNCTION public._pausa_cuota_acreditada(uuid) FROM PUBLIC, anon, authenticated;

-- ¿Hay algún indicio de dinero sobre la cuota (aunque sea parcial, informado o sobre una cuota ya cancelada)?
CREATE OR REPLACE FUNCTION public._pausa_cuota_con_pago(p_sub_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.suscripciones s
    WHERE s.id = p_sub_id
      AND (s.estado IN ('pendiente_verificacion','conciliado')
           OR COALESCE(s.mp_status, '') = 'approved'
           OR EXISTS (SELECT 1 FROM public.mp_account_movements m WHERE m.suscripcion_id = s.id AND m.status = 'approved')
           OR public.obligacion_imputado('suscripcion', s.id) > 0
           OR (COALESCE(s.metodo_pago, 'pendiente') NOT IN ('pendiente','mercadopago') AND COALESCE(s.origen_registro, '') = 'informado_alumno')
           OR public.is_subscription_paid(s.id)))
$function$;
REVOKE ALL ON FUNCTION public._pausa_cuota_con_pago(uuid) FROM PUBLIC, anon, authenticated;

-- Cuota de pausa de una oferta (la que guardó la oferta o la que lleva su marca), del mes exacto.
CREATE OR REPLACE FUNCTION public._pausa_oferta_cuota(p_oferta_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT s.id
  FROM private.pausa_ofertas o
  JOIN public.suscripciones s ON s.alumno_id = o.alumno_id AND s.fecha_inicio = o.periodo_inicio AND s.fecha_fin = o.periodo_fin
  JOIN public.planes p ON p.id = s.plan_id AND p.categoria = 'pausa'
  WHERE o.id = p_oferta_id
    AND (s.id = o.suscripcion_id OR COALESCE(s.notas, '') LIKE '%PAUSA_OFERTA:' || o.id::text || '%')
  ORDER BY public._pausa_cuota_acreditada(s.id) DESC, (s.cancelada_at IS NULL) DESC, (s.id = o.suscripcion_id) DESC, s.created_at DESC
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_cuota(uuid) FROM PUBLIC, anon, authenticated;

-- ¿Esta cuota es de una oferta aceptada cuya baja todavía no fue reemplazada? Mientras tanto la pausa no produce efectos.
CREATE OR REPLACE FUNCTION public._pausa_cuota_espera_baja(p_sub_id uuid, p_alumno_id uuid, p_notas text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM private.pausa_ofertas o
    WHERE o.alumno_id = p_alumno_id AND o.baja_solicitud_id IS NOT NULL AND o.baja_consentida_at IS NOT NULL
      AND o.baja_reemplazada_at IS NULL AND COALESCE(o.baja_resultado, '') <> 'baja_cerrada'
      AND (o.suscripcion_id = p_sub_id OR COALESCE(p_notas, '') LIKE '%PAUSA_OFERTA:' || o.id::text || '%'))
$function$;
REVOKE ALL ON FUNCTION public._pausa_cuota_espera_baja(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- Baja que una oferta todavía puede reemplazar ('baja'), o si su autorización caducó ('cambio').
CREATE OR REPLACE FUNCTION public._pausa_oferta_baja(p_oferta_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN o.baja_solicitud_id IS NULL OR o.baja_reemplazada_at IS NOT NULL
         OR o.baja_resultado IN ('reemplazada','baja_cerrada','vencida') THEN jsonb_build_object('cambio', false)
    WHEN o.baja_resultado IS NOT NULL THEN jsonb_build_object('cambio', true)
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

-- Resuelve, una sola vez, qué pasa con la baja de una oferta aceptada. Devuelve el resultado o NULL si sigue en espera.
--   reemplazada : pago total acreditado, a tiempo y con la baja tal como la consintió el alumno → baja 'evitada'.
--   revision    : hay dinero pero la baja cambió, la cuota estaba cancelada o el pago llegó tarde → nada automático.
--   vencida     : empezó el mes sin pago → se cancela la cuota impaga; la baja sigue igual.
--   baja_cambio : la baja cambió y no hubo pago → se cancela la cuota impaga.
--   baja_cerrada: la baja se cerró sin efecto por otra vía → no hay nada que reemplazar; la pausa sigue como cualquier otra.
CREATE OR REPLACE FUNCTION public._pausa_oferta_baja_resolver(p_oferta_id uuid, p_origen text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_hoy date := public._pausa_hoy();
  v_alumno uuid; v_o record; v_b record; v_sub uuid; v_s_estado text; v_s_canc timestamptz;
  v_misma boolean; v_acred boolean := false; v_pago boolean := false; v_cancelable boolean := false;
  v_res text; v_prev text;
BEGIN
  SELECT o.alumno_id INTO v_alumno FROM private.pausa_ofertas o WHERE o.id = p_oferta_id;
  IF v_alumno IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || v_alumno::text, 0));
  SELECT o.* INTO v_o FROM private.pausa_ofertas o WHERE o.id = p_oferta_id FOR UPDATE;
  IF v_o.baja_solicitud_id IS NULL OR v_o.baja_consentida_at IS NULL OR v_o.baja_reemplazada_at IS NOT NULL THEN
    RETURN NULL;
  END IF;
  IF v_o.baja_resultado IS NOT NULL THEN
    -- Oferta ya cerrada sin pago: si después aparece dinero (pago tardío), queda para revisión. Nada se reactiva.
    v_sub := public._pausa_oferta_cuota(v_o.id);
    IF v_o.baja_resultado IN ('vencida','baja_cambio') AND v_sub IS NOT NULL AND public._pausa_cuota_con_pago(v_sub) THEN
      UPDATE private.pausa_ofertas SET baja_resultado = 'revision', baja_resuelta_at = now() WHERE id = v_o.id;
      INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
      VALUES (NULL, 'sistema', 'pausa_oferta_baja_revision', 'alumno', v_o.alumno_id::text,
              jsonb_build_object('solicitud_id', v_o.baja_solicitud_id, 'oferta_id', v_o.id, 'suscripcion_id', v_sub,
                                 'periodo_inicio', v_o.periodo_inicio, 'resultado_previo', v_o.baja_resultado,
                                 'pago_tardio', true, 'origen', p_origen));
      RETURN 'revision';
    END IF;
    RETURN NULL;
  END IF;
  SELECT b.id, b.estado, b.efectiva_desde INTO v_b FROM public.bajas_solicitudes b WHERE b.id = v_o.baja_solicitud_id FOR UPDATE;
  IF v_b.id IS NULL THEN RETURN NULL; END IF;

  v_sub := public._pausa_oferta_cuota(v_o.id);
  IF v_sub IS NOT NULL THEN
    SELECT s.estado, s.cancelada_at INTO v_s_estado, v_s_canc FROM public.suscripciones s WHERE s.id = v_sub FOR UPDATE;
    v_acred := v_s_canc IS NULL AND public._pausa_cuota_acreditada(v_sub);
    v_pago := public._pausa_cuota_con_pago(v_sub);
    v_cancelable := NOT v_pago AND v_s_estado IN ('pendiente','pago_pendiente','vencida','cancelada');
  END IF;
  v_misma := v_b.estado IN ('solicitada','programada') AND v_b.estado = v_o.baja_estado
             AND v_b.efectiva_desde IS NOT DISTINCT FROM v_o.baja_efectiva_desde;

  IF v_misma THEN
    IF v_acred THEN
      v_res := CASE WHEN v_hoy <= v_o.periodo_fin THEN 'reemplazada' ELSE 'revision' END;
    ELSIF v_hoy < v_o.periodo_inicio THEN
      RETURN NULL;                                   -- todavía se puede pagar: nada cambia
    ELSIF v_sub IS NULL OR v_cancelable THEN
      v_res := 'vencida';
    ELSIF v_s_canc IS NULL AND v_s_estado = 'pendiente_verificacion' AND v_hoy <= v_o.periodo_fin THEN
      RETURN NULL;                                   -- pago informado a tiempo: espera la verificación de Administración
    ELSE
      v_res := 'revision';
    END IF;
  ELSIF v_b.estado IN ('evitada','cancelada_por_alumno') THEN
    v_res := 'baja_cerrada';
  ELSIF v_sub IS NULL OR v_cancelable THEN
    v_res := 'baja_cambio';
  ELSE
    v_res := 'revision';
  END IF;

  IF v_res = 'reemplazada' THEN
    UPDATE public.bajas_solicitudes
    SET estado = 'evitada', evitada_at = now(), evitada_por_user_id = v_o.baja_consentida_by, updated_at = now(),
        evitada_motivo = 'Reemplazada por la pausa de ' || to_char(v_o.periodo_inicio, 'MM/YYYY') || ', paga y aceptada por el alumno'
    WHERE id = v_b.id AND estado = v_b.estado;
    UPDATE public.tareas
    SET estado = 'hecha', cerrada_at = now(),
        nota_cierre = COALESCE(nota_cierre, 'El alumno pagó una pausa de un mes en lugar de la baja')
    WHERE origen = 'baja_solicitada' AND entidad_id = v_b.id::text AND estado IN ('pendiente','en_curso','pospuesta');
  ELSIF v_res IN ('vencida','baja_cambio') AND v_sub IS NOT NULL AND v_s_canc IS NULL THEN
    -- Oferta impaga: no queda deuda. La baja no se toca.
    v_prev := current_setting('app.sub_internal', true);
    PERFORM set_config('app.sub_internal', 'on', true);
    UPDATE public.suscripciones
    SET estado = 'cancelada', cancelada_at = now(), auto_renovacion = false, updated_at = now(),
        cancelada_motivo = 'Oferta de pausa sin pago: se mantiene la baja'
    WHERE id = v_sub AND cancelada_at IS NULL;
    PERFORM set_config('app.sub_internal', COALESCE(v_prev, ''), true);
  END IF;

  UPDATE private.pausa_ofertas
  SET baja_resultado = v_res, baja_resuelta_at = now(),
      baja_reemplazada_at = CASE WHEN v_res = 'reemplazada' THEN now() ELSE baja_reemplazada_at END
  WHERE id = v_o.id;

  INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
  VALUES (CASE WHEN v_res = 'reemplazada' THEN v_o.baja_consentida_by END, 'sistema',
          CASE WHEN v_res = 'reemplazada' THEN 'baja_reemplazada_por_pausa' ELSE 'pausa_oferta_baja_' || v_res END,
          'alumno', v_o.alumno_id::text,
          jsonb_build_object('solicitud_id', v_b.id, 'estado_previo', v_o.baja_estado, 'estado_baja', v_b.estado,
                             'oferta_id', v_o.id, 'suscripcion_id', v_sub, 'periodo_inicio', v_o.periodo_inicio,
                             'consentimiento', true, 'consentida_at', v_o.baja_consentida_at,
                             'pago_acreditado', v_acred, 'origen', p_origen));
  RETURN v_res;
END;
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_baja_resolver(uuid, text) FROM PUBLIC, anon, authenticated;

-- Repaso diario (y red de seguridad si el disparador del pago no pudo tomar los bloqueos).
CREATE OR REPLACE FUNCTION public.resolver_pausas_oferta_baja()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT o.id FROM private.pausa_ofertas o
           WHERE o.baja_solicitud_id IS NOT NULL AND o.baja_consentida_at IS NOT NULL
             AND o.baja_reemplazada_at IS NULL AND o.baja_resultado IS NULL
           ORDER BY o.created_at, o.id
  LOOP
    BEGIN
      IF public._pausa_oferta_baja_resolver(r.id, 'diario') IS NOT NULL THEN n := n + 1; END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'resolver_pausas_oferta_baja: oferta % sin resolver (%)', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN n;
END;
$function$;
REVOKE ALL ON FUNCTION public.resolver_pausas_oferta_baja() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolver_pausas_oferta_baja() TO service_role;

-- Al cambiar el estado de pago de la cuota: resuelve en la misma transacción. Nunca hace fallar el registro del pago:
-- si no consigue los bloqueos a tiempo, lo toma el repaso diario.
CREATE OR REPLACE FUNCTION public.tg_pausa_oferta_baja_pago()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_lt text;
BEGIN
  SELECT o.id INTO v_id FROM private.pausa_ofertas o
  WHERE o.alumno_id = NEW.alumno_id AND o.baja_solicitud_id IS NOT NULL AND o.baja_consentida_at IS NOT NULL
    AND o.baja_reemplazada_at IS NULL AND (o.baja_resultado IS NULL OR o.baja_resultado IN ('vencida','baja_cambio'))
    AND (o.suscripcion_id = NEW.id OR COALESCE(NEW.notas, '') LIKE '%PAUSA_OFERTA:' || o.id::text || '%')
  ORDER BY o.created_at DESC LIMIT 1;
  IF v_id IS NULL THEN RETURN NEW; END IF;
  v_lt := current_setting('lock_timeout', true);
  BEGIN
    PERFORM set_config('lock_timeout', '1500ms', true);
    PERFORM public._pausa_oferta_baja_resolver(v_id, 'pago');
    PERFORM set_config('lock_timeout', COALESCE(v_lt, '0'), true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lock_timeout', COALESCE(v_lt, '0'), true);
    RAISE WARNING 'tg_pausa_oferta_baja_pago: oferta % queda para el repaso diario (%)', v_id, SQLERRM;
  END;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_pausa_oferta_baja_pago() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_z_pausa_oferta_baja_pago ON public.suscripciones;
CREATE TRIGGER trg_z_pausa_oferta_baja_pago AFTER UPDATE ON public.suscripciones
FOR EACH ROW WHEN (NEW.estado IN ('activa','finalizada','conciliado','pendiente_verificacion'))
EXECUTE FUNCTION public.tg_pausa_oferta_baja_pago();

-- Un pago que llega con la baja ya cambiada o efectiva no reactiva al alumno por sí solo: el paso automático que sigue al
-- registro del pago (sin sesión de usuario) se ignora mientras el caso está en revisión. Administración puede reactivar a mano.
CREATE OR REPLACE FUNCTION public.tg_pausa_baja_no_reactivar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL AND EXISTS (
       SELECT 1 FROM private.pausa_ofertas o
       WHERE o.alumno_id = NEW.id AND o.baja_resultado = 'revision' AND o.baja_resuelta_at > now() - interval '15 minutes') THEN
    NEW.estado := OLD.estado;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_pausa_baja_no_reactivar() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_pausa_baja_no_reactivar ON public.alumnos;
CREATE TRIGGER trg_pausa_baja_no_reactivar BEFORE UPDATE OF estado ON public.alumnos
FOR EACH ROW WHEN (OLD.estado = 'inactivo' AND NEW.estado IS DISTINCT FROM OLD.estado)
EXECUTE FUNCTION public.tg_pausa_baja_no_reactivar();

-- Efectos de pausa (0204) con una única excepción nueva: la cuota de una oferta cuya baja aún no fue reemplazada no pausa a nadie.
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

  -- Oferta ligada a una baja que todavía no fue reemplazada por un pago acreditado: la baja manda.
  IF public._pausa_cuota_espera_baja(NEW.id, NEW.alumno_id, NEW.notas) THEN
    RETURN NEW;
  END IF;

  PERFORM public._pausa_aplicar_efectos(NEW.id, NEW.alumno_id, NEW.fecha_inicio, NEW.fecha_fin, 'trigger');
  RETURN NEW;
END;
$function$;

-- Corrida diaria (0204): primero resuelve las ofertas ligadas a una baja; después aplica las pausas que empezaron.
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
  PERFORM public.resolver_pausas_oferta_baja();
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
      AND NOT public._pausa_cuota_espera_baja(s.id, s.alumno_id, s.notas)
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

-- Aceptación (núcleo interno): crea o recupera la única cuota futura de pausa. Si la oferta está ligada a una baja,
-- registra el consentimiento del alumno para esa solicitud exacta y NO toca la baja: se reemplaza al acreditarse el pago.
CREATE OR REPLACE FUNCTION public._pausa_oferta_aceptar(p_oferta_id uuid, p_periodo date, p_precio numeric,
                                                        p_baja_id uuid, p_consiente boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_o record; v_b jsonb; v_omit uuid; v_st jsonb; v_pub jsonb; v_estado text; v_sub uuid; v_notas text;
  v_creada boolean := false; v_reabierta boolean := false; v_res text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  SELECT o.alumno_id INTO v_o FROM private.pausa_ofertas o WHERE o.id = p_oferta_id;
  IF v_o.alumno_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;

  -- Mismo bloqueo que la programación de Administración: una sola decisión por alumno a la vez.
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa_programada:' || v_o.alumno_id::text, 0));
  SELECT o.id, o.alumno_id, o.periodo_inicio, o.periodo_fin, o.accepted_at, o.suscripcion_id, o.baja_solicitud_id,
         o.baja_reemplazada_at, o.baja_consentida_at, o.baja_resultado INTO v_o
  FROM private.pausa_ofertas o WHERE o.id = p_oferta_id AND o.revoked_at IS NULL FOR UPDATE;
  IF v_o.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'oferta_estado', 'no_disponible'); END IF;
  IF v_o.baja_resultado = 'revision' THEN
    RETURN jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'pago_en_revision');
  END IF;

  -- Bloqueo de la solicitud exacta: si Administración la está resolviendo, se espera y se relee.
  IF v_o.baja_solicitud_id IS NOT NULL AND v_o.baja_reemplazada_at IS NULL THEN
    PERFORM 1 FROM public.bajas_solicitudes b WHERE b.id = v_o.baja_solicitud_id FOR UPDATE;
  END IF;
  v_b := public._pausa_oferta_baja(v_o.id);
  IF (v_b->>'cambio')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'baja_cambio');
  END IF;
  v_omit := (v_b->>'baja')::uuid;

  v_st := public._pausa_oferta_estado(v_o.alumno_id, v_o.periodo_inicio, v_omit);
  v_estado := v_st->>'oferta_estado';
  v_pub := v_st - '_plan_id' - '_ret_id' - 'detalle';
  IF v_omit IS NOT NULL THEN
    v_pub := v_pub || jsonb_build_object('baja_solicitud_id', v_omit, 'reemplaza_baja', true, 'baja_reemplazada', false);
  END IF;

  IF v_estado IN ('pagada', 'en_verificacion') THEN
    -- Ya hay un pago: no se cobra de nuevo. Si quedó acreditado y la baja aún espera, se resuelve acá (una sola vez).
    IF v_estado = 'pagada' AND v_omit IS NOT NULL AND v_o.baja_consentida_at IS NOT NULL THEN
      v_res := public._pausa_oferta_baja_resolver(v_o.id, 'reintento');
      IF v_res = 'revision' THEN
        RETURN jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'pago_en_revision');
      END IF;
      v_pub := v_pub || jsonb_build_object('baja_reemplazada', v_res = 'reemplazada');
    END IF;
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
  -- Reemplazar una baja exige el consentimiento explícito del alumno para esa solicitud exacta (en cada intento).
  IF v_omit IS NOT NULL AND (p_baja_id IS DISTINCT FROM v_omit OR p_consiente IS NOT TRUE) THEN
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'bloqueo', 'consentimiento');
  END IF;

  BEGIN
    IF v_estado = 'pendiente_pago' THEN
      v_sub := (v_st->>'suscripcion_id')::uuid;
    ELSE
      v_notas := 'PAUSA_PROGRAMADA PAUSA_OFERTA:' || v_o.id::text
        || CASE WHEN v_st->>'_ret_id' IS NULL THEN '' ELSE ' PAUSA_RETORNO_PLAN:' || (v_st->>'_ret_id') END;
      -- Un intento anterior rechazado o un comprobante rechazado dejan la cuota fuera de curso: se reabre ESA misma
      -- cuota (una sola referencia pagable), siempre que no tenga ningún pago.
      SELECT s.id INTO v_sub
      FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id AND p.categoria = 'pausa'
      WHERE s.alumno_id = v_o.alumno_id AND s.fecha_inicio = v_o.periodo_inicio AND s.fecha_fin = (v_st->>'periodo_fin')::date
        AND s.cancelada_at IS NULL AND s.estado IN ('cancelada','vencida')
        AND (s.id = v_o.suscripcion_id OR COALESCE(s.notas, '') LIKE '%PAUSA_OFERTA:' || v_o.id::text || '%')
        AND NOT public._pausa_cuota_con_pago(s.id)
      ORDER BY (s.id = v_o.suscripcion_id) DESC, s.created_at DESC LIMIT 1
      FOR UPDATE OF s;
      IF v_sub IS NOT NULL THEN
        UPDATE public.suscripciones
        SET estado = 'pendiente', metodo_pago = 'pendiente', mp_status = NULL, origen_registro = 'cargado_admin',
            precio_base = (v_st->>'precio')::numeric, precio_final = (v_st->>'precio')::numeric,
            auto_renovacion = false, notas = v_notas, updated_at = now()
        WHERE id = v_sub;
        v_reabierta := true;
      ELSE
        INSERT INTO public.suscripciones (alumno_id, plan_id, estado, fecha_inicio, fecha_fin,
          metodo_pago, origen_registro, precio_base, precio_final, auto_renovacion, notas)
        VALUES (v_o.alumno_id, (v_st->>'_plan_id')::uuid, 'pendiente', v_o.periodo_inicio, (v_st->>'periodo_fin')::date,
          'pendiente', 'cargado_admin', (v_st->>'precio')::numeric, (v_st->>'precio')::numeric, false, v_notas)
        RETURNING id INTO v_sub;
        v_creada := true;
      END IF;
    END IF;
  EXCEPTION WHEN raise_exception THEN
    -- Se deshace todo lo de este bloque: no hay cuota nueva y la baja sigue como estaba.
    RETURN v_pub || jsonb_build_object('ok', false, 'creada', false, 'oferta_estado', 'bloqueada', 'bloqueo', 'conflicto');
  END;

  IF v_omit IS NOT NULL AND v_o.baja_consentida_at IS NULL THEN
    INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
    VALUES (v_uid, auth.email(), 'alumno', 'pausa_baja_consentimiento', 'alumno', v_o.alumno_id::text,
            jsonb_build_object('solicitud_id', v_omit, 'oferta_id', v_o.id, 'suscripcion_id', v_sub,
                               'periodo_inicio', v_o.periodo_inicio, 'precio', v_st->'precio', 'consentimiento', true,
                               'baja_sigue_vigente_hasta_pago', true));
  END IF;
  IF v_creada OR v_reabierta OR v_o.accepted_at IS NULL OR (v_omit IS NOT NULL AND v_o.baja_consentida_at IS NULL)
     OR v_o.suscripcion_id IS DISTINCT FROM v_sub THEN
    UPDATE private.pausa_ofertas
    SET accepted_at = COALESCE(accepted_at, now()), accepted_by = COALESCE(accepted_by, v_uid), suscripcion_id = v_sub,
        baja_consentida_at = CASE WHEN v_omit IS NOT NULL THEN COALESCE(baja_consentida_at, now()) ELSE baja_consentida_at END,
        baja_consentida_by = CASE WHEN v_omit IS NOT NULL THEN COALESCE(baja_consentida_by, v_uid) ELSE baja_consentida_by END
    WHERE id = v_o.id;
  END IF;
  IF v_creada OR v_reabierta OR v_o.accepted_at IS NULL THEN
    INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
    VALUES (v_uid, 'alumno', 'pausa_oferta_aceptada', 'suscripciones', v_sub::text,
            jsonb_build_object('alumno_id', v_o.alumno_id, 'oferta_id', v_o.id, 'fecha_inicio', v_o.periodo_inicio,
                               'fecha_fin', v_st->'periodo_fin', 'precio', v_st->'precio', 'cuota_existente', NOT v_creada,
                               'cuota_reabierta', v_reabierta, 'baja_pendiente_de_pago', v_omit));
  END IF;

  RETURN v_pub || jsonb_build_object('ok', true, 'creada', v_creada, 'oferta_estado', 'pendiente_pago', 'suscripcion_id', v_sub,
                                     'baja_reemplazada', false, 'baja_pendiente_pago', v_omit IS NOT NULL);
END;
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_aceptar(uuid, date, numeric, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Administración: enlace de pausa como alternativa a UNA solicitud de baja. No cambia la baja ni genera cuota.
-- Si el alumno ya aceptó y la cuota está impaga, devuelve el mismo enlace (la baja sigue vigente hasta el pago).
CREATE OR REPLACE FUNCTION public.admin_pausa_oferta_baja_enlace(p_solicitud_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_ini date := (date_trunc('month', public._pausa_hoy()) + interval '1 month')::date;
  v_alumno uuid; v_b record; v_tipo text; v_st jsonb; v_pub jsonb; v_o record; v_nueva boolean := false; v_estado text;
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
  v_estado := v_st->>'oferta_estado';
  IF v_estado NOT IN ('disponible', 'pendiente_pago') THEN
    IF v_estado = 'en_verificacion' THEN
      v_pub := v_pub || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', 'pausa_en_verificacion');
    ELSIF v_estado = 'pagada' THEN
      v_pub := v_pub || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', 'pausa_pagada');
    END IF;
    RETURN v_pub || jsonb_build_object('ok', false);
  END IF;

  SELECT o.id, o.token, (o.baja_solicitud_id = p_solicitud_id AND o.baja_reemplazada_at IS NULL AND o.baja_resultado IS NULL
                         AND o.baja_estado = v_b.estado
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
                                     'baja_solicitud_id', p_solicitud_id, 'baja_estado', v_b.estado, 'reemplaza_baja', true,
                                     'baja_pendiente_pago', v_estado = 'pendiente_pago');
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_pausa_oferta_baja_enlace(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_pausa_oferta_baja_enlace(uuid) TO authenticated;

-- Administración: en qué quedó la pausa ofrecida para cada solicitud de baja (solo lectura).
CREATE OR REPLACE FUNCTION public.admin_pausa_ofertas_baja_estado(p_solicitud_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (public.has_role(v_actor, 'admin'::app_role) OR public.is_super_admin(v_actor)) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('solicitud_id', x.baja_solicitud_id, 'estado', x.estado, 'periodo_inicio', x.periodo_inicio))
    FROM (
      SELECT DISTINCT ON (o.baja_solicitud_id) o.baja_solicitud_id, o.periodo_inicio,
             COALESCE(o.baja_resultado,
                      CASE WHEN (SELECT s.estado FROM public.suscripciones s WHERE s.id = public._pausa_oferta_cuota(o.id)) = 'pendiente_verificacion'
                           THEN 'en_verificacion' ELSE 'pendiente_pago' END) AS estado
      FROM private.pausa_ofertas o
      WHERE o.baja_solicitud_id = ANY(p_solicitud_ids) AND o.baja_consentida_at IS NOT NULL
      ORDER BY o.baja_solicitud_id, o.baja_consentida_at DESC
    ) x), '[]'::jsonb);
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_pausa_ofertas_baja_estado(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_pausa_ofertas_baja_estado(uuid[]) TO authenticated;

-- Alumno: ver su oferta. Solo lectura. Dice si reemplazaría una baja y si ya aceptó y la baja espera el pago.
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
  SELECT o.alumno_id, o.periodo_inicio, o.baja_resultado, o.baja_consentida_at INTO v_o FROM private.pausa_ofertas o WHERE o.id = v_id;
  IF v_o.baja_resultado = 'revision' THEN
    RETURN jsonb_build_object('ok', true, 'oferta_estado', 'bloqueada', 'bloqueo', 'pago_en_revision');
  END IF;
  v_b := public._pausa_oferta_baja(v_id);
  IF (v_b->>'cambio')::boolean THEN
    RETURN jsonb_build_object('ok', true, 'oferta_estado', 'bloqueada', 'bloqueo', 'baja_cambio');
  END IF;
  v_st := public._pausa_oferta_estado(v_o.alumno_id, v_o.periodo_inicio, (v_b->>'baja')::uuid) - '_plan_id' - '_ret_id' - 'detalle';
  IF v_b ? 'baja' THEN
    v_st := v_st || jsonb_build_object('baja_solicitud_id', v_b->>'baja', 'reemplaza_baja', true,
                                       'baja_pendiente_pago', v_o.baja_consentida_at IS NOT NULL);
  ELSIF v_o.baja_resultado = 'reemplazada' THEN
    v_st := v_st || jsonb_build_object('baja_reemplazada', true);
  END IF;
  RETURN v_st;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_pausa_oferta(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_pausa_oferta(text) TO authenticated;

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
    v_st := v_st || jsonb_build_object('baja_solicitud_id', v_c->>'baja', 'reemplaza_baja', true,
      'baja_pendiente_pago', EXISTS (SELECT 1 FROM private.pausa_ofertas o
                                      WHERE o.alumno_id = p_alumno_id AND o.periodo_inicio = (v_c->>'ini')::date AND o.revoked_at IS NULL
                                        AND o.baja_solicitud_id = (v_c->>'baja')::uuid AND o.baja_consentida_at IS NOT NULL
                                        AND o.baja_reemplazada_at IS NULL));
  END IF;
  RETURN v_st;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_pausa_alternativa_baja(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_pausa_alternativa_baja(uuid) TO authenticated;
