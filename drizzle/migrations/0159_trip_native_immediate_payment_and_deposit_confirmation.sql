-- 1) Receipt: under the standard circuit, payment means are available right after booking (no admin validation step).
--    'automatic_payment_enabled' stays false for already-open pages; new additive keys carry the native state.
CREATE OR REPLACE FUNCTION public._trip_assisted_receipt(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('ok',true,'reference',b.reference,'expires_at',b.expires_at,'validated',b.validated_at IS NOT NULL,'booking_id',b.id,'event_id',b.event_id,'terms',b.terms_snapshot,'automatic_payment_enabled',false,
 'mp_enabled',public._trip_native_flow_event(b.event_id) AND public.trip_native_mp_enabled(b.event_id),
 'transfer',CASE WHEN (b.validated_at IS NOT NULL OR public._trip_native_flow_event(b.event_id)) AND (b.expires_at>now() OR EXISTS(SELECT 1 FROM public.event_reservations rr JOIN public.trip_assisted_reservations ll ON ll.reservation_id=rr.id WHERE ll.booking_id=b.id AND rr.confirmed_at IS NOT NULL AND rr.cancelled_at IS NULL)) AND EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL AND r.balance_due>0) THEN e.metadata->'assisted_sale'->'transfer' ELSE NULL END,
 'reservations',(SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'package',r.package_nombre_snapshot,'total',r.amount_total,'paid',r.amount_paid,'balance',r.balance_due,'status',r.reservation_status,'confirmed_at',r.confirmed_at,'due_now',public._trip_native_due_amount(r.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),
 'next_installment',(SELECT min(i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=r.id AND coalesce(i.status,'') NOT IN ('pagada','condonada','anulada','reprogramada') AND greatest(0,coalesce(i.balance_due,i.amount-coalesce(i.paid_amount,0)))>0),
 'installments',(SELECT jsonb_agg(jsonb_build_object('label',label,'amount',amount,'paid',paid_amount,'due_date',due_date) ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id=r.id)) ORDER BY l.attendee_index) FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id))
 FROM public.trip_assisted_bookings b JOIN public.events e ON e.id=b.event_id WHERE b.id=p_booking_id $function$;

-- 2) Deposit confirmation for the standard circuit: same rule as admin_register_trip_assisted_payment
--    (nothing due today => confirmed), applied to any validated payment path. Idempotent; never raises.
CREATE OR REPLACE FUNCTION public._trip_native_confirm_on_deposit(p_reservation_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; paid numeric; due numeric;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.event_reservations x WHERE x.id=p_reservation_id AND x.reservation_status='pendiente_pago' AND x.cancelled_at IS NULL AND public._trip_native_flow_assisted(x.id,x.event_id)) THEN RETURN false; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF r.reservation_status<>'pendiente_pago' OR r.cancelled_at IS NOT NULL OR r.terminos_pendientes OR NOT coalesce(r.accepted_terms,false) THEN RETURN false; END IF;
 SELECT coalesce(sum(coalesce(equivalent_amount_event_currency,amount)),0) INTO paid FROM public.reservation_payments WHERE reservation_id=r.id AND status='validado' AND anulado_at IS NULL;
 IF paid<=0 OR NOT EXISTS(SELECT 1 FROM public.reservation_installments i WHERE i.reservation_id=r.id AND i.installment_type='sena' AND i.status IN ('pagada','condonada')) THEN RETURN false; END IF;
 due:=coalesce(public._trip_native_due_amount(r.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),0);
 IF due>0 THEN RETURN false; END IF;
 UPDATE public.event_reservations SET reservation_status='confirmada',estado='confirmada',confirmed_at=coalesce(confirmed_at,now()),updated_at=now() WHERE id=r.id;
 INSERT INTO public.reservation_status_history(reservation_id,old_reservation_status,new_reservation_status,old_payment_status,new_payment_status,changed_by,changed_by_role,note)
  VALUES(r.id,r.reservation_status,'confirmada',r.payment_status,r.payment_status,auth.uid(),'sistema','Seña y cuotas vencidas acreditadas: reserva confirmada automáticamente');
 INSERT INTO public.audit_log(user_id,user_role,action,entity_type,entity_id,details)
  VALUES(auth.uid(),'sistema','reserva.confirmada.sena_acreditada','event_reservation',r.id::text,jsonb_build_object('paid',paid,'due_now',due));
 RETURN true;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'trip native deposit confirmation %: %',p_reservation_id,SQLERRM;
 RETURN false;
END $function$;
REVOKE ALL ON FUNCTION public._trip_native_confirm_on_deposit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._trip_native_confirm_on_deposit(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public._trip_native_confirm_on_deposit_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM public._trip_native_confirm_on_deposit(CASE WHEN TG_TABLE_NAME='event_reservations' THEN NEW.id ELSE NEW.reservation_id END);
 RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public._trip_native_confirm_on_deposit_trg() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zzz_trip_native_confirm_on_deposit ON public.event_reservations;
CREATE TRIGGER zzz_trip_native_confirm_on_deposit AFTER UPDATE OF amount_paid, payment_status ON public.event_reservations
 FOR EACH ROW WHEN (NEW.reservation_status='pendiente_pago' AND NEW.cancelled_at IS NULL AND coalesce(NEW.amount_paid,0)>0)
 EXECUTE FUNCTION public._trip_native_confirm_on_deposit_trg();
DROP TRIGGER IF EXISTS zzz_trip_native_confirm_on_deposit ON public.reservation_installments;
CREATE TRIGGER zzz_trip_native_confirm_on_deposit AFTER INSERT OR UPDATE OF paid_amount, status ON public.reservation_installments
 FOR EACH ROW WHEN (NEW.status IN ('pagada','condonada'))
 EXECUTE FUNCTION public._trip_native_confirm_on_deposit_trg();