-- Reconciliación común del estado de mensualidades a partir de pagos_imputaciones.
-- No crea ingresos, créditos, facturas ni movimientos; no modifica metodo_pago, mp_* ni pago_confirmado_at.
-- No hace backfill: solo actúa ante altas/anulaciones/reasignaciones nuevas.

-- 1) Historial append-only de cambios de estado originados por imputaciones ------------------
CREATE TABLE public.suscripcion_imputacion_estado_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  suscripcion_id uuid NOT NULL REFERENCES public.suscripciones(id) ON DELETE CASCADE,
  accion text NOT NULL CHECK (accion IN ('cubierta','revertida','sin_activar')),
  estado_anterior text NOT NULL,
  estado_nuevo text NOT NULL,
  imputado numeric NOT NULL DEFAULT 0,
  saldo_pendiente numeric NOT NULL DEFAULT 0,
  imputacion_id uuid,
  detalle text,
  actor uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_susc_imp_estado_log_sub ON public.suscripcion_imputacion_estado_log (suscripcion_id, created_at DESC);
REVOKE ALL ON public.suscripcion_imputacion_estado_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.suscripcion_imputacion_estado_log TO authenticated;
GRANT ALL ON public.suscripcion_imputacion_estado_log TO service_role;
ALTER TABLE public.suscripcion_imputacion_estado_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins leen historial de estado por imputacion"
  ON public.suscripcion_imputacion_estado_log AS PERMISSIVE FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));

-- 2) Reconciliación única ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconciliar_suscripcion_por_imputaciones(_suscripcion_id uuid, _imputacion_id uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_s public.suscripciones; v_cat text; v_imp numeric; v_pend numeric;
  v_last_accion text; v_last_anterior text; v_target text; v_prev text; v_err text;
BEGIN
  SELECT * INTO v_s FROM public.suscripciones WHERE id = _suscripcion_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'omitida'; END IF;
  SELECT categoria INTO v_cat FROM public.planes WHERE id = v_s.plan_id;
  IF v_s.cancelada_at IS NOT NULL OR v_s.estado IN ('cancelada','pausa') OR COALESCE(v_cat,'') = 'pausa' THEN
    RETURN 'omitida';
  END IF;

  v_imp  := public.obligacion_imputado('suscripcion', _suscripcion_id);
  v_pend := COALESCE(public.obligacion_saldo_pendiente('suscripcion', _suscripcion_id), 0);
  SELECT l.accion, l.estado_anterior INTO v_last_accion, v_last_anterior
    FROM public.suscripcion_imputacion_estado_log l
   WHERE l.suscripcion_id = _suscripcion_id AND l.accion IN ('cubierta','revertida')
   ORDER BY l.created_at DESC, l.id DESC LIMIT 1;

  IF v_imp > 0 AND v_pend <= 0.01 THEN
    -- Cubierta por completo: histórica -> finalizada; vigente o futura -> activa (igual que el flujo de saldo a favor).
    IF NOT (v_s.estado IN ('pendiente','vencida')
            OR (v_s.estado = 'activa' AND v_s.fecha_fin IS NOT NULL AND v_s.fecha_fin < CURRENT_DATE)) THEN
      RETURN 'sin_cambio';
    END IF;
    v_target := CASE WHEN v_s.fecha_fin IS NOT NULL AND v_s.fecha_fin < CURRENT_DATE THEN 'finalizada' ELSE 'activa' END;
  ELSIF v_pend > 0.01 AND v_last_accion = 'cubierta' AND v_s.estado IN ('activa','finalizada') THEN
    -- Dejó de estar cubierta y el estado lo había puesto una imputación: se deshace solo ese cambio.
    v_target := CASE WHEN v_last_anterior = 'activa' THEN 'vencida' ELSE v_last_anterior END;
  ELSE
    RETURN 'sin_cambio';
  END IF;

  v_prev := current_setting('app.sub_internal', true);
  BEGIN
    PERFORM set_config('app.sub_internal', 'on', true);
    UPDATE public.suscripciones SET estado = v_target, updated_at = now() WHERE id = _suscripcion_id;
    PERFORM set_config('app.sub_internal', COALESCE(v_prev,''), true);
  EXCEPTION WHEN OTHERS THEN
    -- Una guarda del ciclo de vida impidió el cambio (p. ej. otro plan vigente): la imputación queda, el acceso no se activa.
    v_err := SQLERRM;
    PERFORM set_config('app.sub_internal', COALESCE(v_prev,''), true);
    INSERT INTO public.suscripcion_imputacion_estado_log(suscripcion_id,accion,estado_anterior,estado_nuevo,imputado,saldo_pendiente,imputacion_id,detalle,actor)
    VALUES (_suscripcion_id,'sin_activar',v_s.estado,v_s.estado,v_imp,v_pend,_imputacion_id,left(v_err,500),auth.uid());
    RETURN 'sin_activar';
  END;

  INSERT INTO public.suscripcion_imputacion_estado_log(suscripcion_id,accion,estado_anterior,estado_nuevo,imputado,saldo_pendiente,imputacion_id,actor)
  VALUES (_suscripcion_id, CASE WHEN v_pend <= 0.01 THEN 'cubierta' ELSE 'revertida' END,
          v_s.estado, v_target, v_imp, v_pend, _imputacion_id, auth.uid());
  RETURN CASE WHEN v_pend <= 0.01 THEN 'cubierta' ELSE 'revertida' END;
END $$;
REVOKE ALL ON FUNCTION public.reconciliar_suscripcion_por_imputaciones(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconciliar_suscripcion_por_imputaciones(uuid,uuid) TO service_role;

-- 3) Disparador común: alta, anulación, reasignación, cambio de importe o borrado -------------
CREATE OR REPLACE FUNCTION public.tg_pagos_imputaciones_reconciliar_suscripcion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.anulado_at IS NOT DISTINCT FROM OLD.anulado_at AND NEW.monto IS NOT DISTINCT FROM OLD.monto
     AND NEW.obligacion_tipo IS NOT DISTINCT FROM OLD.obligacion_tipo AND NEW.obligacion_id IS NOT DISTINCT FROM OLD.obligacion_id THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.obligacion_tipo = 'suscripcion' THEN
    PERFORM public.reconciliar_suscripcion_por_imputaciones(OLD.obligacion_id, OLD.id);
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.obligacion_tipo = 'suscripcion'
     AND (TG_OP = 'INSERT' OR OLD.obligacion_tipo IS DISTINCT FROM 'suscripcion' OR NEW.obligacion_id IS DISTINCT FROM OLD.obligacion_id) THEN
    PERFORM public.reconciliar_suscripcion_por_imputaciones(NEW.obligacion_id, NEW.id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tg_pagos_imputaciones_reconciliar_suscripcion() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_pagos_imputaciones_reconciliar_suscripcion
  AFTER INSERT OR UPDATE OR DELETE ON public.pagos_imputaciones
  FOR EACH ROW EXECUTE FUNCTION public.tg_pagos_imputaciones_reconciliar_suscripcion();

-- 4) Al terminar el período, una mensualidad cubierta solo por imputaciones queda finalizada, no vencida.
CREATE OR REPLACE FUNCTION public.tg_suscripcion_cubierta_por_imputacion_no_vence()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_monto numeric;
BEGIN
  IF NEW.estado = 'vencida' AND OLD.estado = 'activa' AND NEW.cancelada_at IS NULL
     AND EXISTS (SELECT 1 FROM public.pagos_imputaciones pi
                  WHERE pi.obligacion_tipo = 'suscripcion' AND pi.obligacion_id = NEW.id AND pi.anulado_at IS NULL) THEN
    v_monto := COALESCE(public.obligacion_monto('suscripcion', NEW.id), 0);
    IF v_monto > 0 AND public.obligacion_imputado('suscripcion', NEW.id) >= v_monto - 0.01 THEN
      NEW.estado := 'finalizada';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_suscripcion_cubierta_por_imputacion_no_vence() FROM PUBLIC, anon, authenticated;
-- El nombre ordena este disparador justo después de a_auto_expire_subscription.
CREATE TRIGGER a_b_cubierta_por_imputacion_no_vence
  BEFORE UPDATE ON public.suscripciones
  FOR EACH ROW EXECUTE FUNCTION public.tg_suscripcion_cubierta_por_imputacion_no_vence();

-- 5) Reporte de deuda: con imputaciones activas muestra el saldo pendiente real -----------------
CREATE OR REPLACE VIEW public.vw_pagos_por_cobrar WITH (security_invoker = on) AS
 SELECT 'suscripcion'::text AS source,
    s.id AS item_id,
    s.alumno_id,
    a.nombre AS alumno_nombre,
    a.telefono AS alumno_telefono,
    p.nombre AS concepto,
    CASE WHEN imp.suscripcion_id IS NOT NULL THEN public.obligacion_saldo_pendiente('suscripcion'::text, s.id)
         ELSE COALESCE(s.precio_final, p.precio, (0)::numeric) END AS amount,
    COALESCE(p.moneda, 'ARS'::text) AS currency,
    s.fecha_fin AS due_date,
        CASE
            WHEN (s.estado = 'pendiente'::text) THEN 'pendiente'::text
            WHEN ((s.estado = 'activa'::text) AND (s.fecha_fin < CURRENT_DATE) AND (date_trunc('month'::text, (CURRENT_DATE)::timestamp without time zone) = date_trunc('month'::text, (s.fecha_fin + '1 day'::interval))) AND (EXTRACT(day FROM CURRENT_DATE) <= (5)::numeric)) THEN 'pago_pendiente'::text
            WHEN ((s.estado = 'activa'::text) AND (s.fecha_fin < CURRENT_DATE)) THEN 'acceso_pausado'::text
            WHEN (s.estado = 'vencida'::text) THEN 'vencida'::text
            ELSE s.estado
        END AS effective_status,
    s.created_at
   FROM (((public.suscripciones s
     LEFT JOIN public.alumnos a ON ((a.id = s.alumno_id)))
     LEFT JOIN public.planes p ON ((p.id = s.plan_id)))
     LEFT JOIN ( SELECT DISTINCT pi.obligacion_id AS suscripcion_id
                   FROM public.pagos_imputaciones pi
                  WHERE pi.obligacion_tipo = 'suscripcion'::text AND pi.anulado_at IS NULL) imp ON ((imp.suscripcion_id = s.id)))
  WHERE ((s.cancelada_at IS NULL) AND (s.estado <> 'cancelada'::text) AND (s.estado <> 'pausa'::text)
    AND ((s.estado = ANY (ARRAY['pendiente'::text, 'vencida'::text])) OR ((s.estado = 'activa'::text) AND (s.fecha_fin < CURRENT_DATE)))
    AND (imp.suscripcion_id IS NULL OR public.obligacion_saldo_pendiente('suscripcion'::text, s.id) > 0.01))
UNION ALL
 SELECT 'cuota_evento'::text AS source,
    ri.id AS item_id,
    er.alumno_id,
    a.nombre AS alumno_nombre,
    a.telefono AS alumno_telefono,
    COALESCE(e.title, ri.label) AS concepto,
    ri.balance_due AS amount,
    ri.currency,
    ri.due_date,
        CASE
            WHEN ((ri.due_date IS NOT NULL) AND (ri.due_date < CURRENT_DATE)) THEN 'vencida'::text
            ELSE 'pendiente'::text
        END AS effective_status,
    ri.created_at
   FROM (((public.reservation_installments ri
     JOIN public.event_reservations er ON ((er.id = ri.reservation_id)))
     LEFT JOIN public.alumnos a ON ((a.id = er.alumno_id)))
     LEFT JOIN public.events e ON ((e.id = er.event_id)))
  WHERE ((ri.status = ANY (ARRAY['pendiente'::text, 'parcial'::text])) AND (ri.balance_due > (0)::numeric) AND (er.cancelled_at IS NULL));

-- 6) Permisos: solo administración anula, reasigna o imputa -------------------------------------
CREATE OR REPLACE FUNCTION public.anular_imputacion(_id uuid, _motivo text DEFAULT NULL::text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_n int;
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;
  UPDATE public.pagos_imputaciones
     SET anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = _motivo
   WHERE id = _id AND anulado_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;  -- idempotente: false si ya estaba anulada
END $$;
REVOKE ALL ON FUNCTION public.anular_imputacion(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.anular_imputacion(uuid,text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.reasignar_imputacion(uuid,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reasignar_imputacion(uuid,text,uuid,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.imputar_pago_en_deudas(text,uuid,jsonb,text) TO authenticated, service_role;

-- 7) Pruebas con datos ficticios, siempre revertidas ---------------------------------------------
CREATE OR REPLACE FUNCTION public.run_imputacion_estado_regression_tests()
RETURNS TABLE(test integer, estado text, nombre text, detalle text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 v_out jsonb := '[]'::jsonb; v_cta uuid; v_admin uuid;
 v_a1 uuid:=gen_random_uuid(); v_a3 uuid:=gen_random_uuid();
 v_pa uuid:=gen_random_uuid(); v_pb uuid:=gen_random_uuid(); v_pc uuid:=gen_random_uuid(); v_pd uuid:=gen_random_uuid();
 v_pe uuid:=gen_random_uuid(); v_pf uuid:=gen_random_uuid(); v_pg uuid:=gen_random_uuid(); v_ph uuid:=gen_random_uuid();
 v_g1 uuid:=gen_random_uuid(); v_g2 uuid:=gen_random_uuid();
 s_past uuid:=gen_random_uuid(); s_cur uuid:=gen_random_uuid(); s_fut uuid:=gen_random_uuid(); s_part uuid:=gen_random_uuid();
 s_leg uuid:=gen_random_uuid(); s_rem uuid:=gen_random_uuid(); s_re uuid:=gen_random_uuid(); s_ind uuid:=gen_random_uuid();
 g_act uuid:=gen_random_uuid(); g_ven uuid:=gen_random_uuid();
 m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid(); m3 uuid:=gen_random_uuid(); m4 uuid:=gen_random_uuid();
 m5 uuid:=gen_random_uuid(); m6 uuid:=gen_random_uuid();
 d0 date := date_trunc('month', CURRENT_DATE)::date;
 v_err text; v_n integer; v_n2 integer; v_x numeric; v_y numeric; v_e text; v_e2 text; v_e3 text; v_id uuid; v_b boolean;
 v_before jsonb; v_after jsonb; v_claims text; v_c0 integer;
BEGIN
 SELECT id INTO v_cta FROM public.cuentas_mp LIMIT 1;
 SELECT user_id INTO v_admin FROM public.user_roles WHERE role = 'admin'::public.app_role LIMIT 1;
 BEGIN
  PERFORM set_config('app.programa_test','on',true);
  PERFORM set_config('app.sub_internal','on',true);
  v_claims := jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text;
  PERFORM set_config('request.jwt.claims', v_claims, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  INSERT INTO public.alumnos(id,nombre,apellido,email,telefono,grupo,estado) VALUES
   (v_a1,'QA','Imputacion Estado','qa-impest-'||v_a1||'@test.local','+5491100000011','Sin grupo','activo'),
   (v_a3,'QA','Imputacion Guarda','qa-impest-'||v_a3||'@test.local','+5491100000013','Sin grupo','activo');
  INSERT INTO public.planes(id,nombre,precio,moneda,activo,frecuencia) VALUES
   (v_pa,'QA ImpEst A',100000,'ARS',true,'mensual'),(v_pb,'QA ImpEst B',100000,'ARS',true,'mensual'),
   (v_pc,'QA ImpEst C',100000,'ARS',true,'mensual'),(v_pd,'QA ImpEst D',100000,'ARS',true,'mensual'),
   (v_pe,'QA ImpEst E',100000,'ARS',true,'mensual'),(v_pf,'QA ImpEst F',100000,'ARS',true,'mensual'),
   (v_pg,'QA ImpEst G',100000,'ARS',true,'mensual'),(v_ph,'QA ImpEst H',100000,'ARS',true,'mensual');
  INSERT INTO public.planes(id,nombre,precio,moneda,activo,frecuencia,categoria) VALUES
   (v_g1,'QA ImpEst Grupal 1',100000,'ARS',true,'mensual','grupal'),(v_g2,'QA ImpEst Grupal 2',100000,'ARS',true,'mensual','grupal');
  INSERT INTO public.suscripciones(id,alumno_id,plan_id,estado,metodo_pago,origen_registro,precio_base,precio_final,fecha_inicio,fecha_fin) VALUES
   (s_past,v_a1,v_pa,'vencida','pendiente','cargado_admin',60000,60000,(d0-interval '2 month')::date,(d0-interval '1 month'-interval '1 day')::date),
   (s_cur ,v_a1,v_pb,'pendiente','pendiente','cargado_admin',90000,90000,d0,(d0+interval '1 month'-interval '1 day')::date),
   (s_fut ,v_a1,v_pc,'pendiente','pendiente','cargado_admin',50000,50000,(d0+interval '1 month')::date,(d0+interval '2 month'-interval '1 day')::date),
   (s_part,v_a1,v_pd,'vencida','pendiente','cargado_admin',60000,60000,(d0-interval '3 month')::date,(d0-interval '2 month'-interval '1 day')::date),
   (s_leg ,v_a1,v_pe,'finalizada','mercadopago','cargado_admin',74802,74802,(d0-interval '4 month')::date,(d0-interval '3 month'-interval '1 day')::date),
   (s_rem ,v_a1,v_pf,'vencida','pendiente','cargado_admin',78750,78750,(d0-interval '4 month')::date,(d0-interval '3 month'-interval '1 day')::date),
   (s_re  ,v_a1,v_pg,'vencida','pendiente','cargado_admin',60000,60000,(d0-interval '3 month')::date,(d0-interval '2 month'-interval '1 day')::date),
   (s_ind ,v_a1,v_ph,'vencida','pendiente','cargado_admin',30000,30000,(d0-interval '2 month')::date,(d0-interval '1 month'-interval '1 day')::date),
   (g_act ,v_a3,v_g1,'activa','efectivo','cargado_admin',40000,40000,d0,(d0+interval '1 month'-interval '1 day')::date),
   (g_ven ,v_a3,v_g2,'vencida','pendiente','cargado_admin',40000,40000,d0,(d0+interval '1 month'-interval '1 day')::date);
  INSERT INTO public.mp_account_movements(id,cuenta_mp_id,mp_payment_id,amount,currency,status,fecha_movimiento,alumno_id,suscripcion_id,direccion,description) VALUES
   (m1,v_cta,'QA-IE1-'||m1,200000,'ARS','approved',now(),v_a1,NULL,'ingreso','QA completo'),
   (m2,v_cta,'QA-IE2-'||m2,20000,'ARS','approved',now(),v_a1,NULL,'ingreso','QA parcial 1'),
   (m3,v_cta,'QA-IE3-'||m3,40000,'ARS','approved',now(),v_a1,NULL,'ingreso','QA parcial 2'),
   (m4,v_cta,'QA-IE4-'||m4,153552,'ARS','approved',now(),v_a1,s_leg,'ingreso','QA legacy + excedente'),
   (m5,v_cta,'QA-IE5-'||m5,30000,'ARS','approved',now(),v_a1,NULL,'ingreso','QA independiente'),
   (m6,v_cta,'QA-IE6-'||m6,40000,'ARS','approved',now(),v_a3,NULL,'ingreso','QA guarda');
  -- Desde acá, condiciones reales: sin bandera interna.
  PERFORM set_config('app.sub_internal','',true);

  SELECT to_jsonb(s) - 'estado' - 'updated_at' INTO v_before FROM public.suscripciones s WHERE id = s_past;
  SELECT count(*) INTO v_c0 FROM public.cuenta_ajustes WHERE alumno_id IN (v_a1,v_a3);

  -- 1-6: un pago cubre por completo una mensualidad pasada, la vigente y una futura
  PERFORM public.imputar_pago_en_deudas('mp_movement',m1,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_past,'monto',60000),
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_cur,'monto',90000),
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_fut,'monto',50000)),'qa-ie-completo');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_past;
  v_out := v_out||jsonb_build_object('t',1,'n','Mensualidad pasada cubierta por completo queda finalizada','ok',v_e='finalizada','d','estado='||v_e);
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_cur;
  v_out := v_out||jsonb_build_object('t',2,'n','Mensualidad vigente cubierta por completo queda activa','ok',v_e='activa','d','estado='||v_e);
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_fut;
  v_out := v_out||jsonb_build_object('t',3,'n','Mensualidad futura cubierta sigue el flujo existente (activa)','ok',v_e='activa','d','estado='||v_e);
  SELECT count(*) INTO v_n FROM public.vw_pagos_por_cobrar WHERE item_id IN (s_past,s_cur,s_fut);
  v_out := v_out||jsonb_build_object('t',4,'n','Las tres dejan de figurar como deuda','ok',v_n=0,'d','filas en reporte='||v_n);
  SELECT to_jsonb(s) - 'estado' - 'updated_at' INTO v_after FROM public.suscripciones s WHERE id = s_past;
  v_out := v_out||jsonb_build_object('t',5,'n','Solo cambia el estado: medio de pago, datos MP y confirmación intactos','ok',v_before=v_after,'d',CASE WHEN v_before=v_after THEN 'sin otros cambios' ELSE 'cambió otro campo' END);
  SELECT count(*) INTO v_n FROM public.facturacion_cola WHERE referencia_tipo='suscripcion' AND referencia_id IN (s_past,s_cur,s_fut);
  SELECT count(*) INTO v_n2 FROM public.cuenta_ajustes WHERE alumno_id IN (v_a1,v_a3);
  v_out := v_out||jsonb_build_object('t',6,'n','No genera facturas pendientes ni créditos','ok',v_n=0 AND v_n2=v_c0,'d',format('cola=%s creditos nuevos=%s',v_n,v_n2-v_c0));

  -- 7: idempotencia
  SELECT count(*) INTO v_n FROM public.suscripcion_imputacion_estado_log WHERE suscripcion_id IN (s_past,s_cur,s_fut);
  PERFORM public.imputar_pago_en_deudas('mp_movement',m1,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_past,'monto',60000),
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_cur,'monto',90000),
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_fut,'monto',50000)),'qa-ie-completo');
  PERFORM public.reconciliar_suscripcion_por_imputaciones(s_past);
  SELECT count(*) INTO v_n2 FROM public.suscripcion_imputacion_estado_log WHERE suscripcion_id IN (s_past,s_cur,s_fut);
  SELECT count(*) INTO v_x FROM public.pagos_imputaciones WHERE pago_origen_id = m1 AND anulado_at IS NULL;
  v_out := v_out||jsonb_build_object('t',7,'n','Repetir la misma imputación no duplica nada','ok',v_n=3 AND v_n2=3 AND v_x=3,'d',format('historial=%s→%s imputaciones=%s',v_n,v_n2,v_x));

  -- 8-9: parcial y luego segundo pago que completa
  PERFORM public.imputar_pago_en_deudas('mp_movement',m2,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_part,'monto',20000)),'qa-ie-parcial-1');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_part;
  SELECT amount INTO v_x FROM public.vw_pagos_por_cobrar WHERE item_id = s_part;
  v_out := v_out||jsonb_build_object('t',8,'n','Parcial: sigue vencida y el reporte muestra el saldo real','ok',v_e='vencida' AND v_x=40000,'d',format('estado=%s saldo=%s',v_e,v_x));
  PERFORM public.imputar_pago_en_deudas('mp_movement',m3,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_part,'monto',40000)),'qa-ie-parcial-2');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_part;
  SELECT count(*) INTO v_n FROM public.vw_pagos_por_cobrar WHERE item_id = s_part;
  v_out := v_out||jsonb_build_object('t',9,'n','Dos pagos distintos completan la deuda: finalizada y fuera del reporte','ok',v_e='finalizada' AND v_n=0,'d',format('estado=%s filas=%s',v_e,v_n));

  -- 10: pago ya reconocido en otra mensualidad + excedente
  v_x := public.pago_saldo_disponible('mp_movement',m4);
  PERFORM public.imputar_pago_en_deudas('mp_movement',m4,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_rem,'monto',78750)),'qa-ie-excedente');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_rem;
  SELECT s.estado INTO v_e2 FROM public.suscripciones s WHERE id = s_leg;
  SELECT COALESCE(sum(haber),0) INTO v_y FROM public.vw_cuenta_corriente_movimientos
   WHERE alumno_id = v_a1 AND ((fuente_tabla='mp_account_movements' AND fuente_id=m4)
      OR (fuente_tabla='pagos_imputaciones' AND referencia_extra->>'pago_origen_id'=m4::text));
  v_out := v_out||jsonb_build_object('t',10,'n','Excedente de un pago ya aplicado: cubre otra deuda sin reconocer el ingreso dos veces',
    'ok',v_x=78750 AND v_e='finalizada' AND v_e2='finalizada' AND public.pago_saldo_disponible('mp_movement',m4)=0 AND v_y=153552,
    'd',format('disponible antes=%s estado=%s original=%s haber total=%s',v_x,v_e,v_e2,v_y));

  -- 11-13: anulación
  SELECT id INTO v_id FROM public.pagos_imputaciones WHERE pago_origen_id=m1 AND obligacion_id=s_cur AND anulado_at IS NULL;
  v_b := public.anular_imputacion(v_id,'qa');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_cur;
  SELECT amount INTO v_x FROM public.vw_pagos_por_cobrar WHERE item_id = s_cur;
  v_out := v_out||jsonb_build_object('t',11,'n','Anular la imputación de la vigente la devuelve a pendiente con su deuda completa','ok',v_b AND v_e='pendiente' AND v_x=90000,'d',format('estado=%s saldo=%s',v_e,v_x));
  SELECT count(*) INTO v_n FROM public.suscripcion_imputacion_estado_log WHERE suscripcion_id = s_cur;
  v_b := public.anular_imputacion(v_id,'qa');
  SELECT count(*) INTO v_n2 FROM public.suscripcion_imputacion_estado_log WHERE suscripcion_id = s_cur;
  v_out := v_out||jsonb_build_object('t',12,'n','Anular dos veces no hace nada la segunda','ok',NOT v_b AND v_n=v_n2,'d',format('historial=%s→%s',v_n,v_n2));
  SELECT id INTO v_id FROM public.pagos_imputaciones WHERE pago_origen_id=m1 AND obligacion_id=s_past AND anulado_at IS NULL;
  PERFORM public.anular_imputacion(v_id,'qa');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_past;
  v_out := v_out||jsonb_build_object('t',13,'n','Anular la imputación de la pasada la devuelve a vencida','ok',v_e='vencida','d','estado='||v_e);

  -- 14: reasignación
  SELECT id INTO v_id FROM public.pagos_imputaciones WHERE pago_origen_id=m1 AND obligacion_id=s_fut AND anulado_at IS NULL;
  PERFORM public.reasignar_imputacion(v_id,'suscripcion',s_re,'qa');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_fut;
  SELECT s.estado INTO v_e2 FROM public.suscripciones s WHERE id = s_re;
  SELECT amount INTO v_x FROM public.vw_pagos_por_cobrar WHERE item_id = s_re;
  SELECT amount INTO v_y FROM public.vw_pagos_por_cobrar WHERE item_id = s_fut;
  v_out := v_out||jsonb_build_object('t',14,'n','Reasignar: la deuda de origen vuelve a pendiente y la de destino queda parcial',
    'ok',v_e='pendiente' AND v_y=50000 AND v_e2='vencida' AND v_x=10000,'d',format('origen=%s/%s destino=%s/%s',v_e,v_y,v_e2,v_x));

  -- 15: pago independiente registrado después se conserva
  PERFORM public.imputar_pago_en_deudas('mp_movement',m5,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_ind,'monto',30000)),'qa-ie-indep');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_ind;
  UPDATE public.suscripciones SET metodo_pago='efectivo' WHERE id = s_ind;
  SELECT id INTO v_id FROM public.pagos_imputaciones WHERE pago_origen_id=m5 AND obligacion_id=s_ind AND anulado_at IS NULL;
  PERFORM public.anular_imputacion(v_id,'qa');
  SELECT s.estado INTO v_e2 FROM public.suscripciones s WHERE id = s_ind;
  v_out := v_out||jsonb_build_object('t',15,'n','Si hay un pago independiente registrado, anular la imputación no la reabre','ok',v_e='finalizada' AND v_e2='finalizada','d',format('antes=%s después=%s',v_e,v_e2));

  -- 16: la vigente vuelve a cubrirse y, al terminar su período, queda finalizada (no vencida)
  PERFORM public.imputar_pago_en_deudas('mp_movement',m1,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_cur,'monto',90000)),'qa-ie-recubre');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = s_cur;
  PERFORM set_config('app.sub_internal','on',true);
  UPDATE public.suscripciones SET fecha_inicio=(d0-interval '1 month')::date, fecha_fin=(d0-interval '1 day')::date WHERE id = s_cur;
  PERFORM set_config('app.sub_internal','',true);
  SELECT s.estado INTO v_e2 FROM public.suscripciones s WHERE id = s_cur;
  SELECT count(*) INTO v_n FROM public.vw_pagos_por_cobrar WHERE item_id = s_cur;
  v_out := v_out||jsonb_build_object('t',16,'n','Vigente cubierta: al terminar el período queda finalizada y sin deuda','ok',v_e='activa' AND v_e2='finalizada' AND v_n=0,'d',format('vigente=%s vencido el período=%s filas=%s',v_e,v_e2,v_n));

  -- 17: una guarda del ciclo de vida impide activar acceso; la imputación queda y no figura como deuda
  PERFORM public.imputar_pago_en_deudas('mp_movement',m6,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',g_ven,'monto',40000)),'qa-ie-guarda');
  SELECT s.estado INTO v_e FROM public.suscripciones s WHERE id = g_ven;
  SELECT s.estado INTO v_e2 FROM public.suscripciones s WHERE id = g_act;
  SELECT count(*) INTO v_n FROM public.suscripcion_imputacion_estado_log WHERE suscripcion_id = g_ven AND accion='sin_activar';
  SELECT count(*) INTO v_n2 FROM public.vw_pagos_por_cobrar WHERE item_id = g_ven;
  v_out := v_out||jsonb_build_object('t',17,'n','Con otro plan del mismo tipo vigente no se activa un segundo acceso','ok',v_e='vencida' AND v_e2='activa' AND v_n=1 AND v_n2=0,'d',format('estado=%s otro=%s registro=%s filas=%s',v_e,v_e2,v_n,v_n2));

  -- 18-19: quien no es administración no puede imputar ni anular
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role','authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  v_err := NULL;
  BEGIN PERFORM public.imputar_pago_en_deudas('mp_movement',m1,jsonb_build_array(
    jsonb_build_object('obligacion_tipo','suscripcion','obligacion_id',s_past,'monto',1000)),'qa-ie-noadmin');
  EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
  v_out := v_out||jsonb_build_object('t',18,'n','Usuario sin rol de administración no puede imputar','ok',v_err='not_authorized','d',COALESCE(v_err,'no bloqueó'));
  SELECT id INTO v_id FROM public.pagos_imputaciones WHERE pago_origen_id=m1 AND obligacion_id=s_cur AND anulado_at IS NULL;
  v_err := NULL;
  BEGIN PERFORM public.anular_imputacion(v_id,'qa');
  EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
  v_e3 := NULL;
  BEGIN PERFORM public.reasignar_imputacion(v_id,'suscripcion',s_past,'qa');
  EXCEPTION WHEN OTHERS THEN v_e3 := SQLERRM; END;
  SELECT (anulado_at IS NULL) INTO v_b FROM public.pagos_imputaciones WHERE id = v_id;
  v_out := v_out||jsonb_build_object('t',19,'n','Usuario sin rol de administración no puede anular ni reasignar','ok',v_err='not_authorized' AND v_e3='not_authorized' AND v_b
    AND NOT has_function_privilege('anon','public.anular_imputacion(uuid,text)','execute')
    AND NOT has_function_privilege('anon','public.reasignar_imputacion(uuid,text,uuid,text)','execute')
    AND NOT has_function_privilege('anon','public.imputar_pago_en_deudas(text,uuid,jsonb,text)','execute'),
    'd',format('anular=%s reasignar=%s',COALESCE(v_err,'no bloqueó'),COALESCE(v_e3,'no bloqueó')));

  RAISE EXCEPTION 'ROLLBACK_TESTS';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'ROLLBACK_TESTS' THEN
    v_out := v_out||jsonb_build_object('t',0,'n','ERROR FATAL durante las pruebas de estado por imputación','ok',false,'d',SQLERRM);
  END IF;
 END;
 RETURN QUERY SELECT (e->>'t')::int, CASE WHEN (e->>'ok')::boolean THEN 'PASS' ELSE 'FAIL' END, e->>'n', e->>'d'
   FROM jsonb_array_elements(v_out) e ORDER BY (e->>'t')::int;
END $$;
REVOKE ALL ON FUNCTION public.run_imputacion_estado_regression_tests() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_imputacion_estado_regression_tests() TO service_role;

-- 8) La migración solo se aplica si todas las pruebas pasan --------------------------------------
DO $$
DECLARE v_fail text; v_n int;
BEGIN
  CREATE TEMP TABLE _ie_res ON COMMIT DROP AS SELECT * FROM public.run_imputacion_estado_regression_tests();
  SELECT count(*), string_agg(format('#%s %s [%s]', test, nombre, detalle), ' || ') FILTER (WHERE estado <> 'PASS')
    INTO v_n, v_fail FROM _ie_res;
  IF v_fail IS NOT NULL OR v_n < 19 THEN
    RAISE EXCEPTION 'Pruebas de estado por imputación fallidas (% filas): %', v_n, COALESCE(v_fail,'faltan pruebas');
  END IF;
  INSERT INTO public.qa_backfill_test_results(test, estado, nombre, detalle)
  SELECT 400 + test, estado, '[estado-imputacion] ' || nombre, detalle FROM _ie_res;
END $$;
