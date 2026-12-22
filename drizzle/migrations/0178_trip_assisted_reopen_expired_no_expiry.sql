-- Reapertura sin pagos: en viajes sin vencimiento automático la plaza reabierta tampoco vence a las 48 h (misma regla que la reapertura con pago).
CREATE OR REPLACE FUNCTION public._trip_assisted_reopen_expired(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b record;au record;c record;n integer;cnt integer;cap_before integer;cap_after integer;inst jsonb;prev_cancel timestamptz;new_exp timestamptz;hours integer;enabled boolean;native boolean;
BEGIN
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 SELECT assisted_validity_hours,assisted_sale_enabled,native_flow_enabled INTO hours,enabled,native FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF NOT coalesce(enabled,false) THEN RAISE EXCEPTION 'Venta asistida no habilitada'; END IF;
 SELECT * INTO au FROM public.trip_assisted_reopen_authorizations WHERE booking_id=b.id AND used_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reapertura sin autorización individual vigente'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trip_assisted_history WHERE booking_id=b.id AND action='vigencia_vencida')
  OR EXISTS(SELECT 1 FROM public.trip_assisted_history WHERE booking_id=b.id AND action NOT IN ('reserva_creada','vigencia_vencida','alojamiento_liberado_cancelacion')) THEN RAISE EXCEPTION 'Solo se reabre una reserva cancelada automáticamente por vigencia vencida, sin otras gestiones registradas'; END IF;
 IF b.validated_at IS NOT NULL THEN RAISE EXCEPTION 'La reserva tiene una validación previa; revisar manualmente'; END IF;
 n:=jsonb_array_length(b.attendees);
 SELECT count(*),max(r.cancelled_at) INTO cnt,prev_cancel FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id
  WHERE l.booking_id=b.id AND r.cancelled_at IS NOT NULL AND r.reservation_status='cancelada' AND r.estado='cancelada' AND r.confirmed_at IS NULL AND r.amount_paid=0 AND r.balance_due=r.amount_total AND r.payment_status='no_informado';
 IF cnt<>n OR (SELECT count(*) FROM public.trip_assisted_reservations WHERE booking_id=b.id)<>n THEN RAISE EXCEPTION 'Las reservas no están todas canceladas, sin pagos y con saldo íntegro'; END IF;
 IF EXISTS(SELECT 1 FROM public.reservation_payments p JOIN public.trip_assisted_reservations l ON l.reservation_id=p.reservation_id WHERE l.booking_id=b.id)
  OR EXISTS(SELECT 1 FROM public.trip_assisted_receipts WHERE booking_id=b.id) THEN RAISE EXCEPTION 'Existen pagos o ingresos registrados; no se reabre por este circuito'; END IF;
 -- Auditoría de cuotas existentes: no se modifican; deben conservar el contrato aceptado íntegro.
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id AND (
   (SELECT coalesce(sum(i.amount),0) FROM public.reservation_installments i WHERE i.reservation_id=r.id) IS DISTINCT FROM r.amount_total
   OR (SELECT count(*) FROM public.reservation_installments i WHERE i.reservation_id=r.id AND i.installment_type='sena')<>1
   OR EXISTS(SELECT 1 FROM public.reservation_installments i WHERE i.reservation_id=r.id AND (i.status<>'pendiente' OR coalesce(i.paid_amount,0)<>0 OR coalesce(i.condoned_amount,0)<>0))
   OR (SELECT jsonb_agg(jsonb_build_array(i.installment_number,i.amount,i.due_date) ORDER BY i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=r.id)
      IS DISTINCT FROM (SELECT jsonb_agg(jsonb_build_array((x->>'numero')::integer,(x->>'monto')::numeric,(x->>'due_date')::date) ORDER BY (x->>'numero')::integer) FROM jsonb_array_elements(r.payment_plan_snapshot->'calculated'->'installments') x)
  )) THEN RAISE EXCEPTION 'Las cuotas existentes no coinciden con el plan aceptado; revisar manualmente'; END IF;
 SELECT jsonb_agg(jsonb_build_object('reservation_id',i.reservation_id,'number',i.installment_number,'type',i.installment_type,'amount',i.amount,'due_date',i.due_date,'status',i.status,'paid',coalesce(i.paid_amount,0)) ORDER BY i.reservation_id,i.installment_number) INTO inst
  FROM public.reservation_installments i JOIN public.trip_assisted_reservations l ON l.reservation_id=i.reservation_id WHERE l.booking_id=b.id;
 -- Duplicados: ninguna otra reserva activa de la misma persona en fechas superpuestas del mismo alojamiento.
 SELECT e.* INTO c FROM public.trip_capacity_events e WHERE e.event_id=b.event_id;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations mine ON mine.id=l.reservation_id
   JOIN public.event_reservations r ON r.id<>mine.id AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada')
   JOIN public.trip_capacity_events e ON e.event_id=r.event_id AND e.pool_id=b.pool_id AND e.check_in<c.check_out AND e.check_out>c.check_in
   WHERE l.booking_id=b.id AND (
    lower(trim(coalesce(r.external_email,(SELECT email FROM public.alumnos WHERE id=r.alumno_id))))=lower(trim(coalesce(mine.external_email,(SELECT email FROM public.alumnos WHERE id=mine.alumno_id))))
    OR (mine.alumno_id IS NOT NULL AND r.alumno_id=mine.alumno_id))) THEN RAISE EXCEPTION 'La persona ya tiene otra reserva activa en fechas superpuestas'; END IF;
 -- Cupo: mismas reglas del alojamiento compartido que una reserva nueva.
 cap_before:=coalesce((public.get_trip_request_capacity(b.event_id,b.package_id)->>'remaining')::integer,0);
 IF cap_before<n THEN RAISE EXCEPTION 'No hay plazas suficientes en el alojamiento compartido'; END IF;
 new_exp:=CASE WHEN coalesce(native,false) THEN 'infinity'::timestamptz ELSE now()+make_interval(hours=>hours) END;
 PERFORM set_config('app.trip_assisted','reopen:'||b.id::text,true);
 UPDATE public.event_reservations r SET reservation_status='pendiente_pago',estado='pendiente_pago',cancelled_at=NULL,updated_at=now() FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id AND l.booking_id=b.id;
 GET DIAGNOSTICS cnt=ROW_COUNT;
 PERFORM set_config('app.trip_assisted','',true);
 IF cnt<>n THEN RAISE EXCEPTION 'Reapertura incompleta'; END IF;
 cap_after:=coalesce((public.get_trip_request_capacity(b.event_id,b.package_id)->>'remaining')::integer,0);
 IF cap_after<>cap_before-n THEN RAISE EXCEPTION 'El cupo no refleja la reapertura'; END IF;
 UPDATE public.trip_assisted_bookings SET expires_at=new_exp WHERE id=b.id;
 INSERT INTO public.reservation_status_history(reservation_id,old_reservation_status,new_reservation_status,old_payment_status,new_payment_status,changed_by,changed_by_role,note)
  SELECT l.reservation_id,'cancelada','pendiente_pago','no_informado','no_informado',NULL,'admin','Reapertura administrativa autorizada tras cancelación automática por vigencia vencida; pendiente de validación y seña' FROM public.trip_assisted_reservations l WHERE l.booking_id=b.id;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b.id,NULL,'reapertura_administrativa',jsonb_build_object(
  'authority',au.authority,'reason',au.reason,'previous_cancelled_at',prev_cancel,'previous_expires_at',b.expires_at,'new_expires_at',new_exp,
  'people',n,'capacity_remaining_before',cap_before,'capacity_remaining_after',cap_after,'installments_unchanged',inst,
  'sin_pago',true,'sin_validacion',true,'identity_verified',false,'transfer_enabled',false));
 UPDATE public.trip_assisted_reopen_authorizations SET used_at=now(),previous_cancelled_at=prev_cancel,previous_expires_at=b.expires_at,new_expires_at=new_exp,
  audit=jsonb_build_object('people',n,'capacity_remaining_before',cap_before,'capacity_remaining_after',cap_after,'installments',inst) WHERE booking_id=b.id;
 RETURN jsonb_build_object('ok',true,'booking_id',b.id,'people',n,'expires_at',new_exp,'capacity_remaining_after',cap_after);
END $function$;
REVOKE ALL ON FUNCTION public._trip_assisted_reopen_expired(uuid) FROM PUBLIC,anon,authenticated;
