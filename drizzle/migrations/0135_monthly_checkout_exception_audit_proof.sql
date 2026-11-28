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
  IF s.precio_excepcion_autorizado_por IS NULL OR s.precio_excepcion_at IS NULL OR nullif(trim(s.precio_excepcion_motivo),'') IS NULL
    OR NOT public.has_role(s.precio_excepcion_autorizado_por,'admin')
    OR NOT EXISTS(SELECT 1 FROM public.audit_log l WHERE l.user_id=s.precio_excepcion_autorizado_por AND l.entity_type='suscripciones' AND l.entity_id=s.id::text
       AND l.details->>'precio_excepcion_motivo'=s.precio_excepcion_motivo AND l.details->>'precio_excepcion_tipo'=s.precio_excepcion_tipo
       AND CASE WHEN s.precio_excepcion_tipo='porcentaje' THEN l.details->>'precio_excepcion_valor'=s.precio_excepcion_valor::text ELSE l.details->>'precio_final'=s.precio_final::text END)
    OR (s.precio_excepcion_vigencia_hasta IS NOT NULL AND s.precio_excepcion_vigencia_hasta<s.fecha_inicio) THEN RETURN jsonb_build_object('ok',false,'error','Administración debe validar el motivo, la autorización y la auditoría del precio especial.'); END IF;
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