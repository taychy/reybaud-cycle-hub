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
 -- Participant notice: same queue and dedup key as the manual confirmation, one per reservation; never undoes the confirmation.
 BEGIN
  IF r.confirmation_payment_email_sent_at IS NULL THEN
   INSERT INTO public.admin_notification_events(tipo,prioridad,reservation_id,payload,deduplication_key)
    VALUES('reserva_confirmada','general',r.id,jsonb_build_object('alumno_id',r.alumno_id,'external_participant_id',r.external_participant_id,'reason','sena_acreditada'),'confirm:'||r.id::text)
    ON CONFLICT (deduplication_key) DO NOTHING;
   UPDATE public.event_reservations SET confirmation_payment_email_queued_at=coalesce(confirmation_payment_email_queued_at,now()) WHERE id=r.id;
  END IF;
 EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'trip native deposit confirmation notice %: %',p_reservation_id,SQLERRM;
 END;
 RETURN true;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'trip native deposit confirmation %: %',p_reservation_id,SQLERRM;
 RETURN false;
END $function$;