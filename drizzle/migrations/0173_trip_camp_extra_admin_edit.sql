-- January camp: edit a charged extra atomically through the existing audited
-- remove/add operations. Never touch the base package, payments or installments.
CREATE OR REPLACE FUNCTION public.admin_edit_trip_camp_extra(
 p_request_id uuid, p_cantidad integer, p_service_date date, p_note text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE q public.trip_camp_extra_requests; r public.event_reservations; a public.event_addons;
 ru public.trip_camp_extra_rules; new_date date; result jsonb;
 note text := nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF note IS NULL OR length(note)<5 OR length(note)>300 THEN RAISE EXCEPTION 'Escribí el motivo de la modificación (5 a 300 caracteres)'; END IF;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido inexistente'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=q.reservation_id FOR UPDATE;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id FOR UPDATE;
 IF r.event_id NOT IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94')
    OR q.event_id IS DISTINCT FROM r.event_id OR q.status<>'cargada' THEN
   RAISE EXCEPTION 'Solo se modifican cargos vigentes de San Luis enero';
 END IF;
 IF r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','expirada','rechazada') THEN
   RAISE EXCEPTION 'La reserva está cancelada o vencida';
 END IF;
 SELECT * INTO a FROM public.event_addons WHERE id=q.addon_id AND event_id=r.event_id FOR SHARE;
 IF NOT FOUND OR a.precio IS DISTINCT FROM q.unit_price OR a.currency IS DISTINCT FROM q.currency THEN
   RAISE EXCEPTION 'El precio vigente difiere del pactado: requiere revisión administrativa';
 END IF;
 SELECT * INTO ru FROM public.trip_camp_extra_rules WHERE addon_id=q.addon_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'No se encuentran las reglas del extra'; END IF;
 new_date := CASE WHEN ru.per_date OR (ru.meal_slot IS NOT NULL AND ru.fixed_date IS NULL) THEN p_service_date ELSE ru.fixed_date END;
 IF p_cantidad IS NOT DISTINCT FROM q.cantidad AND new_date IS NOT DISTINCT FROM q.service_date THEN
   RAISE EXCEPTION 'No hay cambios para guardar';
 END IF;
 -- An edit must not implicitly confirm a different existing order.
 IF EXISTS (SELECT 1 FROM public.trip_camp_extra_requests x
   WHERE x.reservation_id=r.id AND x.id<>q.id AND x.status IN ('solicitada','confirmada','cargada')
   AND ((x.addon_id=q.addon_id AND (NOT ru.per_date OR x.service_date IS NOT DISTINCT FROM new_date))
     OR (ru.meal_slot IS NOT NULL AND x.meal_slot=ru.meal_slot AND x.service_date IS NOT DISTINCT FROM new_date))) THEN
   RAISE EXCEPTION 'Ya existe otro pedido para ese extra o fecha';
 END IF;
 -- Both calls are in the same transaction. Any validation error rolls back the removal.
 -- The existing removal also prevents changes needing a refund or credit.
 PERFORM public.admin_remove_trip_camp_extra(q.id,'Modificación: '||note);
 result := public.admin_add_trip_camp_extra(r.id,q.addon_id,p_cantidad,q.unit_price,p_service_date,true,'Modificación de '||q.id::text||': '||note);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.admin_edit_trip_camp_extra(uuid,integer,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_edit_trip_camp_extra(uuid,integer,date,text) TO authenticated;

-- Holder can change a pending request atomically, without adding a charge.
CREATE OR REPLACE FUNCTION public.edit_my_trip_camp_extra(
 p_reservation_id uuid, p_request_id uuid, p_cantidad integer, p_service_date date
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; q public.trip_camp_extra_requests;
 ru public.trip_camp_extra_rules; a public.event_addons; d date;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,true);
 IF r.event_id NOT IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94') THEN
   RAISE EXCEPTION 'Evento no habilitado';
 END IF;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id AND reservation_id=r.id FOR UPDATE;
 IF NOT FOUND OR q.status<>'solicitada' THEN RAISE EXCEPTION 'Solo se pueden modificar pedidos pendientes'; END IF;
 SELECT * INTO a FROM public.event_addons WHERE id=q.addon_id AND event_id=r.event_id FOR SHARE;
 IF NOT FOUND OR a.precio IS DISTINCT FROM q.unit_price OR a.currency IS DISTINCT FROM q.currency THEN
   RAISE EXCEPTION 'El precio cambió: actualizá la página y consultá a administración';
 END IF;
 SELECT * INTO ru FROM public.trip_camp_extra_rules WHERE addon_id=q.addon_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Extra no disponible'; END IF;
 d := CASE WHEN ru.per_date THEN p_service_date ELSE ru.fixed_date END;
 IF p_cantidad IS NOT DISTINCT FROM q.cantidad AND d IS NOT DISTINCT FROM q.service_date THEN
   RETURN public.get_my_trip_camp_prep(r.id);
 END IF;
 IF EXISTS (SELECT 1 FROM public.trip_camp_extra_requests x WHERE x.reservation_id=r.id AND x.id<>q.id AND x.status IN ('solicitada','confirmada','cargada')
   AND ((x.addon_id=q.addon_id AND x.service_date IS NOT DISTINCT FROM d)
    OR (ru.meal_slot IS NOT NULL AND x.meal_slot=ru.meal_slot AND x.service_date IS NOT DISTINCT FROM d))) THEN
   RAISE EXCEPTION 'Ya tenés un pedido para esa fecha';
 END IF;
 -- Stock is checked again by the request function; rollback preserves the original
 -- pending request if validation, availability or price verification fails.
 PERFORM public.withdraw_my_trip_camp_extra(r.id,q.id);
 RETURN public.request_my_trip_camp_extra(r.id,q.addon_id,p_cantidad,q.unit_price,p_service_date);
END $$;
REVOKE ALL ON FUNCTION public.edit_my_trip_camp_extra(uuid,uuid,integer,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edit_my_trip_camp_extra(uuid,uuid,integer,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.guest_edit_trip_camp_extra(p_token text,p_reservation_id uuid,p_request_id uuid,p_cantidad integer,p_service_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE out jsonb;
BEGIN
 IF p_token IS NULL OR length(p_token)<32 THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.camp_prep_token',p_token,true);
 out := public.edit_my_trip_camp_extra(p_reservation_id,p_request_id,p_cantidad,p_service_date);
 PERFORM set_config('app.camp_prep_token','',true);
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.guest_edit_trip_camp_extra(text,uuid,uuid,integer,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_edit_trip_camp_extra(text,uuid,uuid,integer,date) TO anon,authenticated;

-- Self-service, scoped to January Full/Mini. The existing pending-request endpoints
-- remain available for legacy clients; the new UI explicitly contracts the extra.
CREATE OR REPLACE FUNCTION public.manage_my_trip_camp_extra(
 p_reservation_id uuid, p_action text, p_request_id uuid, p_addon_id uuid,
 p_cantidad integer, p_expected_price numeric, p_service_date date
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; q public.trip_camp_extra_requests; a public.event_addons;
 ru public.trip_camp_extra_rules; ra public.reservation_addons; e record; d date;
 old_qty integer := 0; delta integer; rem integer; rid uuid; paid numeric; final_total numeric; initial_status text; was_charged boolean := false;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,true);
 initial_status := r.reservation_status;
 IF r.event_id NOT IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94')
 OR NOT coalesce((SELECT financial_confirmation_enabled FROM public.trip_camp_prep_events WHERE event_id=r.event_id),false) THEN
  RAISE EXCEPTION 'La contratación de extras no está habilitada';
 END IF;
 IF p_action NOT IN ('add','edit','remove') OR p_action IS NULL THEN RAISE EXCEPTION 'Acción inválida'; END IF;
 IF p_action IN ('edit','remove') THEN
  SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id AND reservation_id=r.id AND event_id=r.event_id FOR UPDATE;
  IF NOT FOUND OR q.status NOT IN ('solicitada','confirmada','cargada') THEN RAISE EXCEPTION 'Extra no disponible'; END IF;
  was_charged := q.status='cargada';
  IF was_charged THEN old_qty := q.cantidad; END IF;
  p_addon_id := q.addon_id;
 ELSE
  IF p_request_id IS NOT NULL THEN RAISE EXCEPTION 'Acción inválida'; END IF;
 END IF;
 SELECT * INTO a FROM public.event_addons WHERE id=p_addon_id AND event_id=r.event_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Extra no disponible'; END IF;
 SELECT * INTO ru FROM public.trip_camp_extra_rules WHERE addon_id=a.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Extra no disponible'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('trip_camp_stock:'||coalesce(ru.stock_key,a.id::text),0));
 IF p_action='remove' THEN
  IF NOT was_charged THEN
   UPDATE public.trip_camp_extra_requests SET status='retirada' WHERE id=q.id RETURNING * INTO q;
   INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,snapshot) VALUES(q.id,'retirar',auth.uid(),to_jsonb(q));
   RETURN public.get_my_trip_camp_prep(r.id);
  END IF;
  p_cantidad := 0;
  d := q.service_date;
 ELSE
  IF public._trip_camp_extra_state(r,a) IS NULL OR public._trip_camp_extra_state(r,a)='incluido' THEN RAISE EXCEPTION 'Extra no disponible para tu paquete'; END IF;
  IF p_expected_price IS DISTINCT FROM a.precio THEN RAISE EXCEPTION 'El precio cambió: actualizá la reserva'; END IF;
  IF p_action='edit' AND (q.unit_price IS DISTINCT FROM a.precio OR q.currency IS DISTINCT FROM a.currency) THEN RAISE EXCEPTION 'El precio cambió: consultá a administración'; END IF;
  IF ru.per_date OR (ru.meal_slot IS NOT NULL AND ru.fixed_date IS NULL) THEN
   SELECT date AS d0,end_date AS d1 INTO e FROM public.events WHERE id=r.event_id;
   IF p_service_date IS NULL OR e.d0 IS NULL OR e.d1 IS NULL OR p_service_date NOT BETWEEN e.d0 AND e.d1 THEN RAISE EXCEPTION 'Elegí una fecha válida de tu camp'; END IF;
   d := p_service_date;
  ELSE
   IF p_service_date IS NOT NULL AND p_service_date IS DISTINCT FROM ru.fixed_date THEN RAISE EXCEPTION 'Este extra no admite otra fecha'; END IF;
   d := ru.fixed_date;
  END IF;
  IF p_cantidad IS NULL OR p_cantidad<1 OR p_cantidad>least(20,CASE WHEN ru.per_date OR ru.meal_slot IS NOT NULL THEN 1 ELSE coalesce(a.max_por_participante,1) END) THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
  IF p_action='add' THEN
   SELECT * INTO q FROM public.trip_camp_extra_requests x WHERE x.reservation_id=r.id AND x.addon_id=a.id AND x.service_date IS NOT DISTINCT FROM d AND x.status IN ('solicitada','confirmada','cargada') FOR UPDATE;
   IF FOUND THEN
    IF q.status='cargada' AND q.cantidad=p_cantidad AND q.unit_price=a.precio AND q.currency=a.currency THEN RETURN public.get_my_trip_camp_prep(r.id); END IF;
    RAISE EXCEPTION 'Ya tenés este extra: modificalo desde Mis extras';
   END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM public.trip_camp_extra_requests x WHERE x.reservation_id=r.id AND x.id IS DISTINCT FROM q.id AND x.status IN ('solicitada','confirmada','cargada')
    AND ((x.addon_id=a.id AND (NOT ru.per_date OR x.service_date IS NOT DISTINCT FROM d)) OR (ru.meal_slot IS NOT NULL AND x.meal_slot=ru.meal_slot AND x.service_date IS NOT DISTINCT FROM d))) THEN RAISE EXCEPTION 'Ya tenés un extra para esa fecha'; END IF;
  rem := public._trip_camp_extra_remaining(a.id);
  IF rem IS NOT NULL AND p_cantidad-coalesce(q.cantidad,0)>rem THEN RAISE EXCEPTION 'Sin cupo para este extra'; END IF;
 END IF;
 delta := p_cantidad-old_qty;
 -- Only the extra charge changes. Never alter or generate a payment, refund, invoice or installment.
 SELECT * INTO ra FROM public.reservation_addons WHERE reservation_id=r.id AND addon_id=a.id FOR UPDATE;
 IF was_charged AND (ra.id IS NULL OR ra.id IS DISTINCT FROM q.reservation_addon_id OR ra.cantidad<old_qty OR ra.precio_unitario IS DISTINCT FROM q.unit_price OR ra.currency IS DISTINCT FROM q.currency) THEN RAISE EXCEPTION 'El extra no coincide con la reserva: consultá a administración'; END IF;
 IF NOT was_charged AND ra.id IS NOT NULL AND NOT ru.per_date THEN RAISE EXCEPTION 'Este extra ya figura en tu reserva'; END IF;
 IF p_action<>'remove' AND ra.id IS NOT NULL AND (ra.precio_unitario IS DISTINCT FROM a.precio OR ra.currency IS DISTINCT FROM a.currency) THEN RAISE EXCEPTION 'Ya existe un extra con otro precio'; END IF;
 final_total := r.amount_total + delta * CASE WHEN was_charged THEN q.unit_price ELSE a.precio END;
 SELECT coalesce(sum(coalesce(equivalent_amount_event_currency,amount)),0) INTO paid FROM public.reservation_payments WHERE reservation_id=r.id AND status='validado' AND anulado_at IS NULL;
 IF delta<0 AND paid>final_total+0.01 THEN RAISE EXCEPTION 'El extra ya está pagado: solicitá la devolución a administración'; END IF;
 rid := ra.id;
 PERFORM set_config('app.camp_prep','charge',true);
 IF delta<>0 THEN
  IF ra.id IS NULL THEN
   INSERT INTO public.reservation_addons(reservation_id,addon_id,cantidad,precio_unitario,currency,notas,added_by)
   VALUES(r.id,a.id,p_cantidad,a.precio,a.currency,'Contratado desde Mi reserva',auth.uid()) RETURNING id INTO rid;
  ELSIF ra.cantidad+delta=0 THEN
   DELETE FROM public.reservation_addons WHERE id=ra.id;
  ELSE
   UPDATE public.reservation_addons SET cantidad=cantidad+delta WHERE id=ra.id;
  END IF;
 END IF;
 PERFORM set_config('app.camp_prep','',true);
 IF p_action='remove' THEN
  UPDATE public.trip_camp_extra_requests SET status='retirada',decided_by=auth.uid(),decided_at=now(),decision_note='Retirado por titular' WHERE id=q.id RETURNING * INTO q;
 ELSIF p_action='add' THEN
  INSERT INTO public.trip_camp_extra_requests(reservation_id,event_id,addon_id,alumno_id,addon_nombre,meal_slot,service_date,cantidad,unit_price,currency,requested_by,status,decided_by,decided_at,charged_by,charged_at,reservation_addon_id)
  VALUES(r.id,r.event_id,a.id,r.alumno_id,a.nombre,ru.meal_slot,d,p_cantidad,a.precio,a.currency,auth.uid(),'cargada',auth.uid(),now(),auth.uid(),now(),rid) RETURNING * INTO q;
 ELSE
  UPDATE public.trip_camp_extra_requests SET status='cargada',service_date=d,cantidad=p_cantidad,decided_by=auth.uid(),decided_at=now(),decision_note='Modificado por titular',charged_by=auth.uid(),charged_at=now(),reservation_addon_id=rid WHERE id=q.id RETURNING * INTO q;
 END IF;
 INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,note,snapshot) VALUES(q.id,'titular_'||p_action,auth.uid(),'Gestión directa desde Mi reserva',to_jsonb(q));
 PERFORM public.recalculate_reservation_payment_totals(r.id);
 SELECT x.* INTO r FROM public.event_reservations x WHERE x.id=p_reservation_id;
 IF r.reservation_status IS DISTINCT FROM initial_status OR r.amount_total IS DISTINCT FROM final_total THEN RAISE EXCEPTION 'No se pudo recalcular la reserva'; END IF;
 RETURN public.get_my_trip_camp_prep(p_reservation_id);
END $$;
REVOKE ALL ON FUNCTION public.manage_my_trip_camp_extra(uuid,text,uuid,uuid,integer,numeric,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_my_trip_camp_extra(uuid,text,uuid,uuid,integer,numeric,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.guest_manage_trip_camp_extra(p_token text,p_reservation_id uuid,p_action text,p_request_id uuid,p_addon_id uuid,p_cantidad integer,p_expected_price numeric,p_service_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE out jsonb;
BEGIN
 IF p_token IS NULL OR length(p_token)<32 THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.camp_prep_token',p_token,true);
 out := public.manage_my_trip_camp_extra(p_reservation_id,p_action,p_request_id,p_addon_id,p_cantidad,p_expected_price,p_service_date);
 PERFORM set_config('app.camp_prep_token','',true);
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.guest_manage_trip_camp_extra(text,uuid,text,uuid,uuid,integer,numeric,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guest_manage_trip_camp_extra(text,uuid,text,uuid,uuid,integer,numeric,date) TO anon,authenticated;
