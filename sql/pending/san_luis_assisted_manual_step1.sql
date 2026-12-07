-- PENDING REVIEW: NOT APPLIED TO CLOUD. No historical row updates.
-- Scoped to San Luis January 2027 Full/Mini; shared native functions/triggers remain intact.
CREATE OR REPLACE FUNCTION public._trip_assisted_current_due(p_reservation_id uuid,p_date date)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE due numeric;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.reservation_installments WHERE reservation_id=p_reservation_id) THEN
  RAISE EXCEPTION 'No se puede acreditar: faltan las cuotas contractuales';
 END IF;
 SELECT least(coalesce(r.balance_due,r.amount_total,0),coalesce(sum(greatest(0,coalesce(i.balance_due,i.amount-coalesce(i.paid_amount,0)))) FILTER(WHERE (i.installment_type='sena' OR i.due_date<=p_date) AND coalesce(i.status,'') NOT IN ('pagada','condonada','anulada')),0)) INTO due
 FROM public.event_reservations r JOIN public.reservation_installments i ON i.reservation_id=r.id WHERE r.id=p_reservation_id GROUP BY r.balance_due,r.amount_total;
 IF due IS NULL THEN RAISE EXCEPTION 'No se pudo determinar el exigible contractual'; END IF;
 RETURN due;
END $$;
REVOKE ALL ON FUNCTION public._trip_assisted_current_due(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._trip_assisted_current_due(uuid,date) TO service_role;
DO $patch$
DECLARE def text; before text; scoped text := 'b.event_id IN (''408a8eb8-fb62-4a50-ad6d-040bd5716797''::uuid,''5380df24-6bbf-4d25-81cd-a1ab2b41bd94''::uuid)';
BEGIN
 def:=pg_get_functiondef('public._trip_assisted_receipt(uuid)'::regprocedure);before:=def;
 def:=replace(def,'public._trip_native_due_amount(r.id,(now() AT TIME ZONE ''America/Argentina/Buenos_Aires'')::date)', 'CASE WHEN '||scoped||' THEN public._trip_assisted_current_due(r.id,(now() AT TIME ZONE ''America/Argentina/Buenos_Aires'')::date) ELSE public._trip_native_due_amount(r.id,(now() AT TIME ZONE ''America/Argentina/Buenos_Aires'')::date) END');
 IF def=before THEN RAISE EXCEPTION 'Receipt definition changed; review patch'; END IF; EXECUTE def;
 def:=pg_get_functiondef('public.admin_validate_trip_assisted_booking(uuid,text)'::regprocedure);before:=def;
 -- Re-read after shared pool lock: serialize with expiry/cancellation, preserve validation provenance.
 def:=replace(def,'IF b.expires_at<now()', 'SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id FOR UPDATE; IF b.expires_at<now()');
 def:=replace(def,'UPDATE public.trip_assisted_bookings SET validated_by=', 'IF '||scoped||' AND b.validated_at IS NOT NULL THEN RETURN public._trip_assisted_receipt(b.id); END IF; UPDATE public.trip_assisted_bookings SET validated_by=');
 def:=replace(def,'expires_at=greatest(expires_at,now()+interval ''48 hours'')','expires_at=CASE WHEN '||scoped||' THEN expires_at ELSE greatest(expires_at,now()+interval ''48 hours'') END');
 IF def=before OR position('THEN expires_at ELSE' in def)=0 THEN RAISE EXCEPTION 'Validation definition changed; review patch'; END IF; EXECUTE def;
 def:=pg_get_functiondef('public.admin_register_trip_assisted_payment(uuid,uuid,numeric,text,text,date,text)'::regprocedure);before:=def;
 def:=replace(def,'IF NOT capacity.assisted_manual_payment_enabled', 'SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id FOR UPDATE; IF NOT capacity.assisted_manual_payment_enabled');
 def:=replace(def,'SELECT public._trip_native_due_amount(rec.id,(now() AT TIME ZONE ''America/Argentina/Buenos_Aires'')::date) INTO due;', 'IF '||scoped||' THEN SELECT public._trip_assisted_current_due(rec.id,(now() AT TIME ZONE ''America/Argentina/Buenos_Aires'')::date) INTO due; ELSE SELECT public._trip_native_due_amount(rec.id,(now() AT TIME ZONE ''America/Argentina/Buenos_Aires'')::date) INTO due; END IF;');
 -- Queue trigger marks even manual income automatic. Keep this new receipt manual atomically,
 -- before any worker can see it; do not alter queue history, emitter resolution or payment truth.
 def:=replace(def,'PERFORM public.recalculate_reservation_payment_totals(rec.id);', 'IF '||scoped||' THEN UPDATE public.facturacion_cola SET auto_estado=''manual'' WHERE referencia_tipo=''reservation_payment'' AND referencia_id=pid AND estado=''pendiente''; END IF; PERFORM public.recalculate_reservation_payment_totals(rec.id);');
 IF def=before OR position('public._trip_assisted_current_due(rec.id' in def)=0 OR position('auto_estado=''manual''' in def)=0 THEN RAISE EXCEPTION 'Payment definition changed; review patch'; END IF; EXECUTE def;
END $patch$;
