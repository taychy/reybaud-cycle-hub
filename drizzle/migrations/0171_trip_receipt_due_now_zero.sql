-- Con todas las cuotas pagadas el exigible es 0 (antes quedaba vacío y el comprobante no podía mostrarse).
-- Comprobante del participante: mismas claves de siempre + desglose de extras (aditivo).
CREATE OR REPLACE FUNCTION public._trip_assisted_receipt(p_booking_id uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('ok',true,'reference',b.reference,'expires_at',b.expires_at,'validated',b.validated_at IS NOT NULL,'booking_id',b.id,'event_id',b.event_id,'terms',b.terms_snapshot,'automatic_payment_enabled',false,
 'mp_enabled',public._trip_native_flow_event(b.event_id) AND public.trip_native_mp_enabled(b.event_id),
 'transfer',CASE WHEN (b.validated_at IS NOT NULL OR public._trip_native_flow_event(b.event_id)) AND (b.expires_at>now() OR EXISTS(SELECT 1 FROM public.event_reservations rr JOIN public.trip_assisted_reservations ll ON ll.reservation_id=rr.id WHERE ll.booking_id=b.id AND rr.confirmed_at IS NOT NULL AND rr.cancelled_at IS NULL)) AND EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL AND r.balance_due>0) THEN e.metadata->'assisted_sale'->'transfer' ELSE NULL END,
 'reservations',(SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'package',r.package_nombre_snapshot,'total',r.amount_total,'paid',r.amount_paid,'balance',r.balance_due,'status',r.reservation_status,'confirmed_at',r.confirmed_at,'due_now',coalesce(public._trip_native_due_amount(r.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),0),
 'next_installment',(SELECT min(i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=r.id AND coalesce(i.status,'') NOT IN ('pagada','condonada','anulada','reprogramada') AND greatest(0,coalesce(i.balance_due,i.amount-coalesce(i.paid_amount,0)))>0),
 'installments',(SELECT jsonb_agg(jsonb_build_object('label',label,'amount',amount,'paid',paid_amount,'due_date',due_date) ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id=r.id))
  ||(public._trip_extras_summary(r.id)-'installments_balance') ORDER BY l.attendee_index) FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id))
 FROM public.trip_assisted_bookings b JOIN public.events e ON e.id=b.event_id WHERE b.id=p_booking_id $function$;

