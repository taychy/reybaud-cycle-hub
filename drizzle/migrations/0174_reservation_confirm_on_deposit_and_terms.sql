-- Standard-flow confirmation: deposit effectively credited + terms accepted, in either order.
-- Opt-in per trip (events.metadata.auto_confirm_deposit_terms = true). Native assisted flow keeps its own rule.
-- Existing guards are untouched: if one rejects the transition, the reservation simply stays as it was.
CREATE OR REPLACE FUNCTION public._reservation_confirm_on_deposit_terms(p_reservation_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE r record; paid numeric; sena_total numeric; sena_n integer; sena_ok integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.event_reservations x JOIN public.events e ON e.id=x.event_id
   WHERE x.id=p_reservation_id AND x.reservation_status='solicitud_enviada' AND x.cancelled_at IS NULL
     AND coalesce(x.estado,'')<>'cancelada' AND coalesce(x.accepted_terms,false) AND NOT x.terminos_pendientes
     AND e.metadata->>'auto_confirm_deposit_terms'='true'
     AND NOT public._trip_native_flow_assisted(x.id,x.event_id)) THEN RETURN false; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF r.reservation_status<>'solicitud_enviada' OR r.cancelled_at IS NOT NULL OR coalesce(r.estado,'')='cancelada'
    OR r.terminos_pendientes OR NOT coalesce(r.accepted_terms,false) OR r.terminos_aceptados_at IS NULL THEN RETURN false; END IF;
 -- Deposit instalment(s): fully paid, never condoned.
 SELECT count(*), count(*) FILTER (WHERE i.status='pagada' AND coalesce(i.condoned_amount,0)=0 AND coalesce(i.paid_amount,0)>=i.amount), coalesce(sum(i.amount),0)
   INTO sena_n, sena_ok, sena_total
   FROM public.reservation_installments i WHERE i.reservation_id=r.id AND i.installment_type='sena';
 IF sena_n=0 OR sena_ok<>sena_n OR sena_total<=0 THEN RETURN false; END IF;
 -- Backed by validated, non-voided money.
 SELECT coalesce(sum(coalesce(p.obligation_amount_contract,p.equivalent_amount_event_currency,p.amount)),0) INTO paid
   FROM public.reservation_payments p WHERE p.reservation_id=r.id AND p.status='validado' AND p.anulado_at IS NULL;
 IF paid<sena_total THEN RETURN false; END IF;
 PERFORM set_config('app.reservation_auto_confirm','on',true);
 UPDATE public.event_reservations SET reservation_status='reserva_confirmada', estado='confirmada',
   confirmed_at=coalesce(confirmed_at,now()), updated_at=now() WHERE id=r.id;
 PERFORM set_config('app.reservation_auto_confirm','off',true);
 INSERT INTO public.reservation_status_history(reservation_id,old_reservation_status,new_reservation_status,old_payment_status,new_payment_status,changed_by,changed_by_role,note)
  VALUES(r.id,r.reservation_status,'reserva_confirmada',r.payment_status,r.payment_status,auth.uid(),'sistema','Seña acreditada y condiciones aceptadas: reserva confirmada automáticamente');
 INSERT INTO public.audit_log(user_id,user_role,action,entity_type,entity_id,details)
  VALUES(auth.uid(),'sistema','reserva.confirmada.sena_y_condiciones','event_reservation',r.id::text,jsonb_build_object('paid',paid,'sena',sena_total));
 RETURN true;
EXCEPTION WHEN OTHERS THEN
 PERFORM set_config('app.reservation_auto_confirm','off',true);
 RAISE WARNING 'reservation deposit+terms confirmation %: %',p_reservation_id,SQLERRM;
 RETURN false;
END $fn$;
REVOKE ALL ON FUNCTION public._reservation_confirm_on_deposit_terms(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._reservation_confirm_on_deposit_terms_trg()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE rid uuid;
BEGIN
 rid:=(to_jsonb(NEW)->>(CASE WHEN TG_TABLE_NAME='event_reservations' THEN 'id' ELSE 'reservation_id' END))::uuid;
 PERFORM public._reservation_confirm_on_deposit_terms(rid);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'reservation deposit+terms confirmation trigger: %',SQLERRM;
 RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public._reservation_confirm_on_deposit_terms_trg() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zzy_reservation_confirm_on_deposit_terms ON public.event_reservations;
CREATE TRIGGER zzy_reservation_confirm_on_deposit_terms
 AFTER UPDATE OF accepted_terms, terminos_pendientes, amount_paid, payment_status ON public.event_reservations
 FOR EACH ROW WHEN (new.reservation_status='solicitud_enviada' AND new.cancelled_at IS NULL AND coalesce(new.accepted_terms,false) AND NOT new.terminos_pendientes)
 EXECUTE FUNCTION public._reservation_confirm_on_deposit_terms_trg();

DROP TRIGGER IF EXISTS zzy_reservation_confirm_on_deposit_terms ON public.reservation_installments;
CREATE TRIGGER zzy_reservation_confirm_on_deposit_terms
 AFTER INSERT OR UPDATE OF paid_amount, status ON public.reservation_installments
 FOR EACH ROW WHEN (new.status='pagada' AND new.installment_type='sena')
 EXECUTE FUNCTION public._reservation_confirm_on_deposit_terms_trg();

DROP TRIGGER IF EXISTS zzy_reservation_confirm_on_deposit_terms ON public.reservation_payments;
CREATE TRIGGER zzy_reservation_confirm_on_deposit_terms
 AFTER INSERT OR UPDATE OF status, anulado_at ON public.reservation_payments
 FOR EACH ROW WHEN (new.status='validado' AND new.anulado_at IS NULL)
 EXECUTE FUNCTION public._reservation_confirm_on_deposit_terms_trg();

-- Enabled for Maratona dles Dolomites 2027 only.
UPDATE public.events SET metadata=coalesce(metadata,'{}'::jsonb)||'{"auto_confirm_deposit_terms":true}'::jsonb
 WHERE id='78a739f4-9b06-47af-bc6d-d8a1705e2477';

-- Self-test on non-persistent changes: everything inside is rolled back by the ZZ999 handler.
-- Any failed assertion aborts the whole migration.
DO $t$
DECLARE ev uuid:='78a739f4-9b06-47af-bc6d-d8a1705e2477';
 valeria uuid:='0cafbaf1-7234-4cd7-ad87-7f2d205f0ad2'; diego uuid:='ff974859-bb0b-40aa-a10e-7a1d09ad6d41';
 jp uuid:='81442833-3759-4d2e-b106-4abf2efc3bf3'; fernando uuid:='a4a637b1-82c2-48c9-9eaa-8fc4a2edb6bd';
 adm uuid; ver text; s record; n integer; out jsonb:='{}';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.event_reservations WHERE id IN (valeria,diego,jp) AND event_id=ev AND reservation_status='solicitud_enviada' AND terminos_pendientes) THEN
  RAISE NOTICE 'self-test skipped: fixtures not present'; RETURN; END IF;
 SELECT user_id INTO adm FROM public.user_roles WHERE role='admin'::public.app_role LIMIT 1;
 ver:=public.event_terms_snapshot(ev)->>'version';
 BEGIN
  -- Order 1: terms first (participant link, no session), then validated deposit by Administración.
  PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','',true);
  PERFORM public._accept_reservation_terms(valeria,ver,'enlace');
  SELECT * INTO s FROM public.event_reservations WHERE id=valeria;
  IF s.reservation_status<>'solicitud_enviada' OR s.confirmed_at IS NOT NULL THEN RAISE EXCEPTION 'T1a: confirmó sin seña'; END IF;
  PERFORM set_config('request.jwt.claim.sub',adm::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',adm,'role','authenticated')::text,true);
  INSERT INTO public.reservation_payments(reservation_id,amount,currency,payment_method,status,equivalent_amount_event_currency,event_currency,original_amount,original_currency)
   VALUES(valeria,500,'EUR','efectivo','validado',500,'EUR',500,'EUR');
  SELECT reservation_status INTO s FROM public.event_reservations WHERE id=valeria;
  IF s.reservation_status<>'solicitud_enviada' THEN RAISE EXCEPTION 'T1b: confirmó con la cuota Seña impaga'; END IF;
  UPDATE public.reservation_installments SET paid_amount=500,status='pagada' WHERE reservation_id=valeria AND installment_type='sena';
  UPDATE public.event_reservations SET amount_paid=500,payment_status='parcial' WHERE id=valeria;
  SELECT * INTO s FROM public.event_reservations WHERE id=valeria;
  IF s.reservation_status<>'reserva_confirmada' OR s.estado<>'confirmada' OR s.confirmed_at IS NULL THEN RAISE EXCEPTION 'T1c: no confirmó (estado %)',s.reservation_status; END IF;
  -- Idempotency: more touches add no second transition.
  UPDATE public.event_reservations SET payment_status='parcial',amount_paid=500 WHERE id=valeria;
  UPDATE public.reservation_installments SET status='pagada' WHERE reservation_id=valeria AND installment_type='sena';
  IF public._reservation_confirm_on_deposit_terms(valeria) THEN RAISE EXCEPTION 'T1d: reconfirmó'; END IF;
  SELECT count(*) INTO n FROM public.reservation_status_history WHERE reservation_id=valeria AND new_reservation_status='reserva_confirmada';
  IF n<>1 THEN RAISE EXCEPTION 'T1e: % transiciones',n; END IF;

  -- Order 2: deposit already credited (Diego), then terms accepted with an Administración session.
  PERFORM public._accept_reservation_terms(diego,ver,'app');
  SELECT * INTO s FROM public.event_reservations WHERE id=diego;
  IF s.reservation_status<>'reserva_confirmada' OR s.confirmed_at IS NULL THEN RAISE EXCEPTION 'T2: no confirmó (estado %)',s.reservation_status; END IF;
  SELECT count(*) INTO n FROM public.reservation_status_history WHERE reservation_id=diego AND new_reservation_status='reserva_confirmada';
  IF n<>1 THEN RAISE EXCEPTION 'T2: % transiciones',n; END IF;

  -- Condoned deposit never confirms.
  PERFORM public._accept_reservation_terms(jp,ver,'app');
  UPDATE public.reservation_installments SET status='condonada',condoned_amount=500 WHERE reservation_id=jp AND installment_type='sena';
  IF public._reservation_confirm_on_deposit_terms(jp) OR (SELECT reservation_status FROM public.event_reservations WHERE id=jp)<>'solicitud_enviada' THEN RAISE EXCEPTION 'T3: confirmó con seña condonada'; END IF;
  -- Cancelled reservation is ignored.
  IF public._reservation_confirm_on_deposit_terms(fernando) THEN RAISE EXCEPTION 'T4: confirmó una cancelada'; END IF;
  RAISE EXCEPTION 'rollback fixtures' USING ERRCODE='ZZ999';
 EXCEPTION WHEN SQLSTATE 'ZZ999' THEN NULL;
 END;
 PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','',true);
 -- Nothing from the test may remain.
 IF EXISTS(SELECT 1 FROM public.event_reservations WHERE id IN (valeria,diego,jp) AND (reservation_status<>'solicitud_enviada' OR NOT terminos_pendientes OR confirmed_at IS NOT NULL)) THEN RAISE EXCEPTION 'self-test dejó cambios'; END IF;
END $t$;