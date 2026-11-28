CREATE OR REPLACE FUNCTION public._subscription_period_quote(p_sub_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.suscripciones%ROWTYPE; d record; b numeric; f numeric; chosen uuid; reason text := 'tarifa_del_periodo';
BEGIN
 SELECT * INTO s FROM public.suscripciones WHERE id=p_sub_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','Mensualidad no encontrada.'); END IF;
 IF s.fecha_inicio IS NULL OR s.precio_final IS NULL THEN RETURN jsonb_build_object('ok',false,'error','Administración debe revisar el período y el importe de esta mensualidad.'); END IF;
 IF s.pago_confirmado_at IS NOT NULL OR s.mp_status='approved' OR s.estado IN ('activa','conciliado','finalizada') THEN
  RETURN jsonb_build_object('ok',true,'paid',true,'id',s.id,'plan_id',s.plan_id,'fecha_inicio',s.fecha_inicio,'fecha_fin',s.fecha_fin,'precio_base',s.precio_base,'precio_final',s.precio_final,'descuento_id',s.descuento_id);
 END IF;
 IF s.cancelada_at IS NOT NULL OR s.estado NOT IN ('pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado') THEN RETURN jsonb_build_object('ok',false,'error','Esta mensualidad no admite un nuevo pago.'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.precio_historial h WHERE h.plan_id=s.plan_id AND h.programado AND s.fecha_inicio>=h.fecha_vigencia) THEN
  RETURN jsonb_build_object('ok',true,'paid',false,'id',s.id,'plan_id',s.plan_id,'fecha_inicio',s.fecha_inicio,'fecha_fin',s.fecha_fin,'precio_base',s.precio_base,'precio_final',s.precio_final,'descuento_id',s.descuento_id,'reason','importe_contractual_sin_cambio_programado');
 END IF;
 b:=public.tarifa_vigente_plan(s.plan_id,s.fecha_inicio); f:=b;
 IF b IS NULL OR b<0 THEN RETURN jsonb_build_object('ok',false,'error','No se pudo confirmar la tarifa del período.'); END IF;
 IF s.precio_excepcion_tipo IS NOT NULL THEN
  IF s.precio_excepcion_autorizado_por IS NULL OR s.precio_excepcion_at IS NULL OR nullif(trim(s.precio_excepcion_motivo),'') IS NULL OR (s.precio_excepcion_vigencia_hasta IS NOT NULL AND s.precio_excepcion_vigencia_hasta<s.fecha_inicio) THEN RETURN jsonb_build_object('ok',false,'error','Administración debe validar el motivo y la autorización del precio especial.'); END IF;
  IF s.precio_excepcion_tipo='porcentaje' AND s.precio_excepcion_valor BETWEEN 0 AND 100 THEN f:=round(b*(1-s.precio_excepcion_valor/100));
  ELSIF s.precio_excepcion_tipo IN ('fijo','monto_fijo') AND s.precio_final>=0 THEN f:=s.precio_final;
  ELSE RETURN jsonb_build_object('ok',false,'error','Administración debe revisar el tipo de precio especial.'); END IF;
  reason:='excepcion_autorizada'; chosen:=s.descuento_id;
 ELSE
  IF s.precio_base IS DISTINCT FROM b AND NOT EXISTS(SELECT 1 FROM public.precio_historial h WHERE h.plan_id=s.plan_id AND h.programado AND s.precio_base IN (h.precio_anterior,h.precio_nuevo)) THEN RETURN jsonb_build_object('ok',false,'error','Administración debe documentar el precio especial antes de modificarlo.'); END IF;
  FOR d IN SELECT x.* FROM public.descuentos x JOIN public.descuentos_alumno a ON a.descuento_id=x.id
    WHERE a.alumno_id=s.alumno_id AND a.activo AND x.activo AND x.aplica_a IN ('planes','todo') AND x.evento_id IS NULL
      AND (a.fecha_inicio IS NULL OR a.fecha_inicio<=s.fecha_inicio) AND (a.fecha_fin IS NULL OR a.fecha_fin>=s.fecha_inicio)
      AND (x.vigencia_desde IS NULL OR x.vigencia_desde<=s.fecha_inicio) AND (x.vigencia_hasta IS NULL OR x.vigencia_hasta>=s.fecha_inicio)
      AND (x.categoria<>'segunda_actividad' OR EXISTS (
        SELECT 1 FROM public.suscripciones o JOIN public.planes p ON p.id=o.plan_id
        WHERE o.alumno_id=s.alumno_id AND o.id<>s.id AND o.cancelada_at IS NULL
          AND o.estado IN ('activa','pendiente_verificacion','pago_pendiente','acceso_pausado') AND p.categoria<>'pausa'
          AND o.fecha_inicio<=COALESCE(s.fecha_fin,s.fecha_inicio) AND (o.fecha_fin IS NULL OR o.fecha_fin>=s.fecha_inicio)
          AND (o.created_at,o.id)<(s.created_at,s.id))) ORDER BY x.id
  LOOP
   IF d.valor IS NULL OR d.valor<0 OR (d.tipo<>'fijo' AND d.valor>100) THEN CONTINUE; END IF;
   IF (CASE WHEN d.tipo='fijo' THEN greatest(0,b-d.valor) ELSE round(b*(1-d.valor/100)) END)<f THEN
    f:=CASE WHEN d.tipo='fijo' THEN greatest(0,b-d.valor) ELSE round(b*(1-d.valor/100)) END; chosen:=d.id;
   END IF;
  END LOOP;
  IF s.descuento_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.descuentos x JOIN public.descuentos_alumno a ON a.descuento_id=x.id
     WHERE x.id=s.descuento_id AND a.alumno_id=s.alumno_id AND a.activo AND x.activo AND x.aplica_a IN ('planes','todo') AND x.evento_id IS NULL
       AND (a.fecha_inicio IS NULL OR a.fecha_inicio<=s.fecha_inicio) AND (a.fecha_fin IS NULL OR a.fecha_fin>=s.fecha_inicio)
       AND (x.vigencia_desde IS NULL OR x.vigencia_desde<=s.fecha_inicio) AND (x.vigencia_hasta IS NULL OR x.vigencia_hasta>=s.fecha_inicio)) THEN RETURN jsonb_build_object('ok',false,'error','Administración debe revisar el descuento de esta mensualidad.'); END IF;
  IF s.descuento_id IS NULL AND s.precio_final IS DISTINCT FROM s.precio_base AND chosen IS NULL THEN RETURN jsonb_build_object('ok',false,'error','Administración debe documentar el acuerdo de precio antes del pago.'); END IF;
 END IF;
 RETURN jsonb_build_object('ok',true,'paid',false,'id',s.id,'plan_id',s.plan_id,'fecha_inicio',s.fecha_inicio,'fecha_fin',s.fecha_fin,'precio_base',b,'precio_final',f,'descuento_id',chosen,'reason',reason);
END; $$;
REVOKE ALL ON FUNCTION public._subscription_period_quote(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._subscription_period_quote(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_pending_subscription_checkout(p_alumno_id uuid,p_plan_id uuid,p_sub_id uuid DEFAULT NULL,p_fecha_inicio date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.alumnos a WHERE a.id=p_alumno_id AND (a.user_id=auth.uid() OR lower(a.email)=lower(auth.jwt()->>'email'))) THEN RAISE EXCEPTION 'No autorizado para consultar esta mensualidad.' USING ERRCODE='42501'; END IF;
 SELECT s.id INTO sid FROM public.suscripciones s WHERE s.alumno_id=p_alumno_id AND s.plan_id=p_plan_id
  AND (p_sub_id IS NULL OR s.id=p_sub_id)
  AND (p_sub_id IS NOT NULL OR (s.estado IN ('pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado') AND s.cancelada_at IS NULL
    AND (p_fecha_inicio IS NULL OR s.fecha_inicio=p_fecha_inicio) AND (s.fecha_fin IS NULL OR s.fecha_fin>=(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date)))
  ORDER BY s.created_at DESC,s.id LIMIT 1;
 IF sid IS NULL THEN IF p_sub_id IS NOT NULL THEN RAISE EXCEPTION 'La mensualidad seleccionada no corresponde a este alumno y plan.'; END IF; RETURN NULL; END IF;
 RETURN public._subscription_period_quote(sid);
END; $$;
REVOKE ALL ON FUNCTION public.get_pending_subscription_checkout(uuid,uuid,uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_pending_subscription_checkout(uuid,uuid,uuid,date) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.reuse_pending_subscription(p_sub_id uuid,p_alumno_id uuid,p_plan_id uuid,p_estado text,p_descuento_id uuid,p_precio_base numeric,p_precio_final numeric,p_metodo_pago text DEFAULT NULL,p_origen_registro text DEFAULT NULL,p_notas text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.suscripciones%ROWTYPE; q jsonb; prev text;
BEGIN
 SELECT * INTO s FROM public.suscripciones WHERE id=p_sub_id FOR UPDATE;
 IF NOT FOUND OR s.alumno_id IS DISTINCT FROM p_alumno_id OR s.plan_id IS DISTINCT FROM p_plan_id THEN RAISE EXCEPTION 'SUB_OWNER_MISMATCH'; END IF;
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.alumnos a WHERE a.id=s.alumno_id AND (a.user_id=auth.uid() OR lower(a.email)=lower(auth.jwt()->>'email'))) THEN RAISE EXCEPTION 'No autorizado para modificar esta mensualidad.' USING ERRCODE='42501'; END IF;
 IF p_estado NOT IN ('pendiente','pendiente_verificacion') THEN RAISE EXCEPTION 'INVALID_TARGET_STATE'; END IF;
 q:=public._subscription_period_quote(s.id);
 IF NOT (q->>'ok')::boolean THEN RAISE EXCEPTION '%',q->>'error'; END IF;
 IF (q->>'paid')::boolean THEN RAISE EXCEPTION 'Esta mensualidad ya está pagada; no se modificó.'; END IF;
 IF p_precio_final IS NULL OR p_precio_final IS DISTINCT FROM (q->>'precio_final')::numeric THEN RAISE EXCEPTION 'El precio del período cambió o no está confirmado. Recargá el checkout antes de pagar.'; END IF;
 prev:=current_setting('app.sub_internal',true); PERFORM set_config('app.sub_internal','on',true);
 UPDATE public.suscripciones SET estado=p_estado,precio_base=(q->>'precio_base')::numeric,precio_final=(q->>'precio_final')::numeric,descuento_id=(q->>'descuento_id')::uuid,
  metodo_pago=COALESCE(p_metodo_pago,metodo_pago),origen_registro=COALESCE(p_origen_registro,origen_registro),
  notas=CASE WHEN p_notas IS NULL THEN notas WHEN notas IS NULL THEN p_notas WHEN position(p_notas in notas)>0 THEN notas ELSE notas||' | '||p_notas END
 WHERE id=s.id AND (estado IS DISTINCT FROM p_estado OR precio_base IS DISTINCT FROM (q->>'precio_base')::numeric OR precio_final IS DISTINCT FROM (q->>'precio_final')::numeric OR descuento_id IS DISTINCT FROM (q->>'descuento_id')::uuid
  OR (p_metodo_pago IS NOT NULL AND metodo_pago IS DISTINCT FROM p_metodo_pago) OR (p_origen_registro IS NOT NULL AND origen_registro IS DISTINCT FROM p_origen_registro) OR (p_notas IS NOT NULL AND position(p_notas in COALESCE(notas,''))=0));
 PERFORM set_config('app.sub_internal',COALESCE(prev,''),true);
 IF s.precio_base IS DISTINCT FROM (q->>'precio_base')::numeric OR s.precio_final IS DISTINCT FROM (q->>'precio_final')::numeric OR s.descuento_id IS DISTINCT FROM (q->>'descuento_id')::uuid THEN
  INSERT INTO public.audit_log(user_id,user_role,action,entity_type,entity_id,details) VALUES(auth.uid(),'alumno','checkout_tarifa_por_periodo','suscripciones',s.id::text,
    jsonb_build_object('fecha_inicio',s.fecha_inicio,'precio_base_anterior',s.precio_base,'precio_final_anterior',s.precio_final,'precio_base',q->'precio_base','precio_final',q->'precio_final','motivo',q->>'reason','importe_presentado_y_autorizado',p_precio_final));
 END IF;
 RETURN s.id;
END; $$;
REVOKE ALL ON FUNCTION public.reuse_pending_subscription(uuid,uuid,uuid,text,uuid,numeric,numeric,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reuse_pending_subscription(uuid,uuid,uuid,text,uuid,numeric,numeric,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_subscription_checkout_payment(p_sub_id uuid,p_alumno_id uuid,p_plan_id uuid,p_expected_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.suscripciones%ROWTYPE; q jsonb; msg text;
BEGIN
 SELECT * INTO s FROM public.suscripciones WHERE id=p_sub_id FOR UPDATE;
 IF NOT FOUND OR s.alumno_id IS DISTINCT FROM p_alumno_id OR s.plan_id IS DISTINCT FROM p_plan_id THEN RETURN jsonb_build_object('ok',false,'error','Solicitud de pago inválida.'); END IF;
 q:=public._subscription_period_quote(s.id);
 IF NOT COALESCE((q->>'ok')::boolean,false) THEN msg:=q->>'error';
 ELSIF (q->>'paid')::boolean THEN msg:='Esta mensualidad ya está pagada.';
 ELSIF p_expected_amount IS NULL OR p_expected_amount IS DISTINCT FROM s.precio_final OR s.precio_final IS DISTINCT FROM (q->>'precio_final')::numeric OR s.precio_base IS DISTINCT FROM (q->>'precio_base')::numeric THEN msg:='El importe no coincide con la tarifa de la mensualidad. Recargá el checkout; si continúa, contactá administración. No se inició ningún cobro.';
 ELSIF s.precio_final<=0 THEN msg:='Esta mensualidad no requiere un cobro por Mercado Pago.';
 END IF;
 IF msg IS NOT NULL THEN
  INSERT INTO public.audit_log(user_role,action,entity_type,entity_id,details) VALUES('system','checkout_pago_bloqueado','suscripciones',s.id::text,jsonb_build_object('fecha_inicio',s.fecha_inicio,'precio_final',s.precio_final,'importe_presentado',p_expected_amount,'motivo',msg));
  RETURN jsonb_build_object('ok',false,'error',msg);
 END IF;
 RETURN q;
END; $$;
REVOKE ALL ON FUNCTION public.validate_subscription_checkout_payment(uuid,uuid,uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validate_subscription_checkout_payment(uuid,uuid,uuid,numeric) TO service_role;