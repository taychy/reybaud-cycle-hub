-- Extras del camp (viajes con Preparar mi camp): alta o confirmación + cargo en una única acción administrativa auditada,
-- como la carga de extras de octubre: suma al total y al saldo, sin registrar pagos ni tocar precio base, seña, cuotas o fechas.

-- Saldo de extras = saldo de la reserva que no está cubierto por cuotas pendientes (las cuotas conservan su importe y fecha).
CREATE OR REPLACE FUNCTION public._trip_extras_summary(p_reservation_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT jsonb_build_object(
  'base',coalesce(r.price_snapshot,r.amount_total-x.total),
  'extras_total',x.total,
  'extras_balance',least(x.total,greatest(0,coalesce(r.balance_due,0)-i.pending)),
  'installments_balance',i.pending,
  'extras',x.items)
 FROM public.event_reservations r,
  LATERAL (SELECT coalesce(sum(ra.subtotal),0) AS total,
     coalesce(jsonb_agg(jsonb_build_object('name',a.nombre,'quantity',ra.cantidad,'subtotal',ra.subtotal) ORDER BY ra.created_at,ra.id),'[]'::jsonb) AS items
   FROM public.reservation_addons ra JOIN public.event_addons a ON a.id=ra.addon_id WHERE ra.reservation_id=r.id) x,
  LATERAL (SELECT coalesce(sum(greatest(0,coalesce(ri.balance_due,ri.amount-coalesce(ri.paid_amount,0)))),0) AS pending
   FROM public.reservation_installments ri WHERE ri.reservation_id=r.id AND coalesce(ri.status,'') NOT IN ('pagada','condonada','anulada')) i
 WHERE r.id=p_reservation_id $$;
REVOKE ALL ON FUNCTION public._trip_extras_summary(uuid) FROM PUBLIC, anon, authenticated;

-- Confirma (si falta) y carga un pedido existente, en una sola transacción. Reintento: no duplica.
CREATE OR REPLACE FUNCTION public.admin_confirm_charge_trip_camp_extra(p_request_id uuid, p_service_date date DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE q public.trip_camp_extra_requests; r public.event_reservations; was text; t0 numeric; s0 text;
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido inexistente'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=q.reservation_id FOR UPDATE;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id FOR UPDATE;
 was := q.status; t0 := r.amount_total; s0 := r.reservation_status;
 IF q.status NOT IN ('solicitada','confirmada','cargada') THEN RAISE EXCEPTION 'El pedido fue rechazado o retirado: cargá uno nuevo'; END IF;
 IF q.status='solicitada' THEN PERFORM public.admin_decide_trip_camp_extra(q.id,'confirmar',p_note,p_service_date); END IF;
 IF q.status<>'cargada' THEN
  PERFORM public.admin_charge_trip_camp_extra(q.id);
  -- Mismo recálculo que usa el registro de pagos: actualiza saldo y estado de pago; no cambia importes ni fechas de cuotas.
  PERFORM public.recalculate_reservation_payment_totals(q.reservation_id);
  SELECT * INTO r FROM public.event_reservations WHERE id=q.reservation_id;
  IF r.reservation_status IS DISTINCT FROM s0 THEN RAISE EXCEPTION 'Un extra no cambia el estado de la reserva'; END IF;
  INSERT INTO public.audit_log(user_id,user_role,action,entity_type,entity_id,details)
   VALUES(auth.uid(),'admin','reserva.extra.cargado','event_reservation',q.reservation_id::text,
    jsonb_build_object('request_id',q.id,'addon_id',q.addon_id,'extra',q.addon_nombre,'cantidad',q.cantidad,'unit_price',q.unit_price,'estado_previo_pedido',was,'total_antes',t0,'total_despues',r.amount_total,'saldo_despues',r.balance_due,'nota',nullif(btrim(coalesce(p_note,'')),'')));
 END IF;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id;
 RETURN jsonb_build_object('request',to_jsonb(q),'already_charged',was='cargada','total',r.amount_total,'paid',r.amount_paid,'balance',r.balance_due)||public._trip_extras_summary(q.reservation_id);
END $$;

-- Alta administrativa directa desde la ficha: registra el pedido en nombre del participante (o toma el pedido abierto idéntico),
-- valida disponibilidad, paquete, fecha, cupo y precio con las mismas reglas del pedido propio, y lo carga en la misma acción.
CREATE OR REPLACE FUNCTION public.admin_add_trip_camp_extra(p_reservation_id uuid, p_addon_id uuid, p_cantidad integer, p_expected_price numeric, p_service_date date DEFAULT NULL, p_consent boolean DEFAULT false, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.event_reservations; a public.event_addons; ru public.trip_camp_extra_rules; q public.trip_camp_extra_requests;
 st text; d date; e record; rem int; other text; note text := nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF NOT coalesce(p_consent,false) THEN RAISE EXCEPTION 'Confirmá que el participante pidió este extra y conoce su precio'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva inexistente'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trip_camp_prep_events s WHERE s.event_id=r.event_id) OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id) THEN
  RAISE EXCEPTION 'Esta reserva no usa los extras del camp'; END IF;
 IF NOT coalesce((SELECT s.financial_confirmation_enabled FROM public.trip_camp_prep_events s WHERE s.event_id=r.event_id),false) THEN
  RAISE EXCEPTION 'La confirmación financiera de extras está deshabilitada para este viaje'; END IF;
 IF r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','expirada','rechazada') THEN RAISE EXCEPTION 'La reserva está cancelada o vencida'; END IF;
 SELECT * INTO a FROM public.event_addons WHERE id=p_addon_id AND event_id=r.event_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Extra no disponible para esta reserva'; END IF;
 SELECT * INTO ru FROM public.trip_camp_extra_rules WHERE addon_id=a.id;
 st := public._trip_camp_extra_state(r,a);
 IF st IS NULL THEN RAISE EXCEPTION 'Extra no disponible para esta reserva: está inactivo, sin precio o no corresponde a su paquete'; END IF;
 IF st='incluido' THEN RAISE EXCEPTION 'Ya está incluido en el paquete'; END IF;
 SELECT date AS d0, end_date AS d1 INTO e FROM public.events WHERE id=r.event_id;
 IF ru.per_date OR (ru.meal_slot IS NOT NULL AND ru.fixed_date IS NULL) THEN
  IF p_service_date IS NULL THEN RAISE EXCEPTION 'Elegí la fecha del servicio'; END IF;
  IF e.d0 IS NULL OR e.d1 IS NULL OR p_service_date < e.d0 OR p_service_date > e.d1 THEN RAISE EXCEPTION 'La fecha está fuera del camp'; END IF;
  d := p_service_date;
 ELSE
  IF p_service_date IS NOT NULL AND p_service_date IS DISTINCT FROM ru.fixed_date THEN RAISE EXCEPTION 'Este extra no admite elegir fecha'; END IF;
  d := ru.fixed_date;
 END IF;
 IF p_cantidad IS NULL OR p_cantidad<1 OR p_cantidad > (CASE WHEN ru.per_date OR ru.meal_slot IS NOT NULL THEN 1 ELSE coalesce(a.max_por_participante,1) END) THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
 IF p_expected_price IS DISTINCT FROM a.precio THEN RAISE EXCEPTION 'El precio cambió; actualizá la ficha'; END IF;
 -- Pedido abierto del mismo extra (con la misma fecha, o una comida todavía sin fecha): se resuelve ese, no se duplica.
 SELECT * INTO q FROM public.trip_camp_extra_requests x WHERE x.reservation_id=r.id AND x.addon_id=a.id AND x.status IN ('solicitada','confirmada','cargada')
  AND (x.service_date IS NOT DISTINCT FROM d OR (x.service_date IS NULL AND ru.meal_slot IS NOT NULL AND NOT ru.per_date)) ORDER BY x.created_at LIMIT 1 FOR UPDATE;
 IF FOUND THEN
  IF q.status='cargada' THEN RAISE EXCEPTION 'Este extra ya figura en la reserva'; END IF;
  IF q.cantidad<>p_cantidad OR q.unit_price IS DISTINCT FROM a.precio THEN RAISE EXCEPTION 'Ya hay un pedido abierto de este extra con otra cantidad o precio: resolvelo desde la lista de pedidos'; END IF;
 ELSE
  IF ru.meal_slot IS NOT NULL AND d IS NOT NULL THEN
   SELECT x.addon_nombre INTO other FROM public.trip_camp_extra_requests x WHERE x.reservation_id=r.id AND x.meal_slot=ru.meal_slot AND x.service_date=d AND x.status IN ('solicitada','confirmada','cargada') LIMIT 1;
   IF other IS NOT NULL THEN RAISE EXCEPTION 'Ya tiene % para esa fecha (%): no se duplica', CASE ru.meal_slot WHEN 'cena' THEN 'una cena' ELSE 'un almuerzo' END, other; END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM public.reservation_addons WHERE reservation_id=r.id AND addon_id=a.id) AND NOT ru.per_date THEN RAISE EXCEPTION 'Este extra ya figura en la reserva'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trip_camp_stock:'||coalesce(ru.stock_key,a.id::text),0));
  rem := public._trip_camp_extra_remaining(a.id);
  IF rem IS NOT NULL AND p_cantidad > rem THEN RAISE EXCEPTION 'Sin cupo para este extra'; END IF;
  INSERT INTO public.trip_camp_extra_requests(reservation_id,event_id,addon_id,alumno_id,addon_nombre,meal_slot,service_date,cantidad,unit_price,currency,requested_by)
  VALUES (r.id,r.event_id,a.id,r.alumno_id,a.nombre,ru.meal_slot,d,p_cantidad,a.precio,a.currency,auth.uid()) RETURNING * INTO q;
  INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,note,snapshot)
  VALUES (q.id,'solicitar_admin',auth.uid(),'Alta administrativa a pedido del participante, declarada por quien opera'||coalesce(' · '||note,''),to_jsonb(q));
 END IF;
 RETURN public.admin_confirm_charge_trip_camp_extra(q.id, CASE WHEN q.service_date IS NULL AND q.meal_slot IS NOT NULL THEN p_service_date END,
  coalesce(note,'Confirmado desde la ficha de la reserva'));
END $$;

-- Quita un extra ya sumado: baja auditada con motivo; nunca deja lo acreditado por encima del total ni toca pagos.
CREATE OR REPLACE FUNCTION public.admin_remove_trip_camp_extra(p_request_id uuid, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE q public.trip_camp_extra_requests; r public.event_reservations; ra public.reservation_addons; paid numeric; note text := nullif(btrim(coalesce(p_note,'')),''); t0 numeric; s0 text;
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido inexistente'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=q.reservation_id FOR UPDATE;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id FOR UPDATE;
 IF q.status<>'cargada' THEN RAISE EXCEPTION 'Solo se quita un extra ya sumado a la reserva; un pedido sin cargo se rechaza'; END IF;
 IF note IS NULL OR length(note)<5 THEN RAISE EXCEPTION 'Escribí el motivo de la baja del extra'; END IF;
 SELECT * INTO ra FROM public.reservation_addons WHERE id=q.reservation_addon_id AND reservation_id=q.reservation_id FOR UPDATE;
 IF NOT FOUND OR ra.cantidad<q.cantidad THEN RAISE EXCEPTION 'El extra cargado ya no coincide con el pedido: requiere revisión'; END IF;
 SELECT coalesce(sum(coalesce(equivalent_amount_event_currency,amount)),0) INTO paid FROM public.reservation_payments WHERE reservation_id=r.id AND status='validado' AND anulado_at IS NULL;
 t0 := r.amount_total; s0 := r.reservation_status;
 IF paid > r.amount_total - q.cantidad*ra.precio_unitario + 0.01 THEN RAISE EXCEPTION 'Lo acreditado supera el total sin este extra: primero resolvé la devolución o el crédito por su circuito'; END IF;
 PERFORM set_config('app.camp_prep','charge',true);
 IF ra.cantidad>q.cantidad THEN UPDATE public.reservation_addons SET cantidad=cantidad-q.cantidad WHERE id=ra.id;
 ELSE DELETE FROM public.reservation_addons WHERE id=ra.id; END IF;
 PERFORM set_config('app.camp_prep','',true);
 UPDATE public.trip_camp_extra_requests SET status='rechazada', decided_by=auth.uid(), decided_at=now(), decision_note='Extra quitado por Administración: '||note WHERE id=q.id RETURNING * INTO q;
 INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,note,snapshot) VALUES (q.id,'quitar_cargo',auth.uid(),note,to_jsonb(q));
 PERFORM public.recalculate_reservation_payment_totals(q.reservation_id);
 SELECT * INTO r FROM public.event_reservations WHERE id=q.reservation_id;
 IF r.reservation_status IS DISTINCT FROM s0 THEN RAISE EXCEPTION 'Un extra no cambia el estado de la reserva'; END IF;
 INSERT INTO public.audit_log(user_id,user_role,action,entity_type,entity_id,details)
  VALUES(auth.uid(),'admin','reserva.extra.quitado','event_reservation',q.reservation_id::text,
   jsonb_build_object('request_id',q.id,'addon_id',q.addon_id,'extra',q.addon_nombre,'cantidad',q.cantidad,'total_antes',t0,'total_despues',r.amount_total,'saldo_despues',r.balance_due,'motivo',note));
 RETURN jsonb_build_object('request',to_jsonb(q),'total',r.amount_total,'paid',r.amount_paid,'balance',r.balance_due)||public._trip_extras_summary(q.reservation_id);
END $$;

-- Lectura administrativa del desglose (base, extras y saldo de extras) para la ficha.
CREATE OR REPLACE FUNCTION public.admin_get_trip_extras_summary(p_reservation_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 RETURN coalesce(public._trip_extras_summary(p_reservation_id),'{}'::jsonb)
  ||jsonb_build_object('financial_enabled',coalesce((SELECT s.financial_confirmation_enabled FROM public.trip_camp_prep_events s JOIN public.event_reservations r ON r.event_id=s.event_id WHERE r.id=p_reservation_id),false));
END $$;

REVOKE ALL ON FUNCTION public.admin_confirm_charge_trip_camp_extra(uuid,date,text), public.admin_add_trip_camp_extra(uuid,uuid,integer,numeric,date,boolean,text), public.admin_remove_trip_camp_extra(uuid,text), public.admin_get_trip_extras_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_confirm_charge_trip_camp_extra(uuid,date,text), public.admin_add_trip_camp_extra(uuid,uuid,integer,numeric,date,boolean,text), public.admin_remove_trip_camp_extra(uuid,text), public.admin_get_trip_extras_summary(uuid) TO authenticated;

-- Comprobante del participante: mismas claves de siempre + desglose de extras (aditivo).
CREATE OR REPLACE FUNCTION public._trip_assisted_receipt(p_booking_id uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('ok',true,'reference',b.reference,'expires_at',b.expires_at,'validated',b.validated_at IS NOT NULL,'booking_id',b.id,'event_id',b.event_id,'terms',b.terms_snapshot,'automatic_payment_enabled',false,
 'mp_enabled',public._trip_native_flow_event(b.event_id) AND public.trip_native_mp_enabled(b.event_id),
 'transfer',CASE WHEN (b.validated_at IS NOT NULL OR public._trip_native_flow_event(b.event_id)) AND (b.expires_at>now() OR EXISTS(SELECT 1 FROM public.event_reservations rr JOIN public.trip_assisted_reservations ll ON ll.reservation_id=rr.id WHERE ll.booking_id=b.id AND rr.confirmed_at IS NOT NULL AND rr.cancelled_at IS NULL)) AND EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL AND r.balance_due>0) THEN e.metadata->'assisted_sale'->'transfer' ELSE NULL END,
 'reservations',(SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'package',r.package_nombre_snapshot,'total',r.amount_total,'paid',r.amount_paid,'balance',r.balance_due,'status',r.reservation_status,'confirmed_at',r.confirmed_at,'due_now',public._trip_native_due_amount(r.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),
 'next_installment',(SELECT min(i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=r.id AND coalesce(i.status,'') NOT IN ('pagada','condonada','anulada','reprogramada') AND greatest(0,coalesce(i.balance_due,i.amount-coalesce(i.paid_amount,0)))>0),
 'installments',(SELECT jsonb_agg(jsonb_build_object('label',label,'amount',amount,'paid',paid_amount,'due_date',due_date) ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id=r.id))
  ||(public._trip_extras_summary(r.id)-'installments_balance') ORDER BY l.attendee_index) FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id))
 FROM public.trip_assisted_bookings b JOIN public.events e ON e.id=b.event_id WHERE b.id=p_booking_id $function$;

-- Habilita el cargo de extras confirmados en San Luis enero (Full y Mini). Cada extra sigue necesitando estar activo y con precio.
UPDATE public.trip_camp_prep_events SET financial_confirmation_enabled=true
 WHERE event_id IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94') AND NOT financial_confirmation_enabled;
