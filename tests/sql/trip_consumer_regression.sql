SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',false);
CREATE TEMP TABLE consumer_baseline AS SELECT md5(jsonb_agg(to_jsonb(r) ORDER BY id)::text) AS hash FROM public.event_reservations r;
DO $$ DECLARE c jsonb; d jsonb; sid uuid:='11111111-1111-4111-8111-111111111111'; ev uuid:='408a8eb8-fb62-4a50-ad6d-040bd5716797'; rid uuid; BEGIN
 c:=public.submit_event_consumer_request(ev,'arrepentimiento','persona@example.invalid','','',sid,repeat('a',64),NULL);
 ASSERT c->>'ok'='true'; ASSERT c->>'status'='recibida';
 ASSERT (SELECT identity_state='pendiente' AND reservation_id IS NULL FROM public.event_consumer_requests WHERE id=(c->>'receipt_code')::uuid),'email no autoriza';
 ASSERT public.submit_event_consumer_request(ev,'arrepentimiento','persona@example.invalid','','',sid,repeat('a',64),NULL)=c,'doble clic';
 ASSERT (SELECT count(*) FROM public.event_consumer_requests)=1;
 ASSERT (SELECT count(*) FROM public.event_consumer_request_history)=1;
 ASSERT public.get_event_consumer_receipt((c->>'receipt_code')::uuid,repeat('b',64)) IS NULL,'recibo protegido';
 d:=public.get_event_consumer_receipt((c->>'receipt_code')::uuid,repeat('a',64)); ASSERT d->>'kind'='arrepentimiento' AND NOT (d?'contact_email') AND NOT (d?'reference'),'constancia sin datos privados';
 BEGIN PERFORM public.submit_event_consumer_request(ev,'baja','persona@example.invalid','','',sid,repeat('a',64),NULL); RAISE EXCEPTION 'must fail'; EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'La solicitud ya fue%'; END;
 PERFORM public.admin_review_event_consumer_request((c->>'receipt_code')::uuid,'en_revision','Contacto pendiente de validación',NULL);
 PERFORM public.admin_review_event_consumer_request((c->>'receipt_code')::uuid,'en_revision','Contacto pendiente de validación',NULL);
 ASSERT (SELECT count(*) FROM public.event_consumer_request_history)=2,'revision idempotente';
 ASSERT (SELECT hash FROM consumer_baseline)=(SELECT md5(jsonb_agg(to_jsonb(r) ORDER BY id)::text) FROM public.event_reservations r),'no cancela ni reescribe';
 ASSERT NOT EXISTS(SELECT 1 FROM public.reservation_payments),'no mueve dinero';
 BEGIN PERFORM public.submit_event_consumer_request('ffffffff-ffff-4fff-8fff-ffffffffffff','baja','persona@example.invalid','','',gen_random_uuid(),repeat('a',64),NULL); RAISE EXCEPTION 'must fail'; EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'Revisá el contacto%'; END;
END $$;
-- A lawyer flag alone is not required; approved conditions and mandatory disclosures remain required.
DO $$ BEGIN
 UPDATE public.events SET metadata=jsonb_set(metadata,'{terms_validation,legal_review_confirmed}','false');
 ASSERT public._trip_native_checkout_ready('408a8eb8-fb62-4a50-ad6d-040bd5716797'),'sin firma adicional';
 UPDATE public.events SET metadata=jsonb_set(metadata,'{terms_validation,insurance,accredited}','false') WHERE id='408a8eb8-fb62-4a50-ad6d-040bd5716797';
 ASSERT NOT public._trip_native_checkout_ready('408a8eb8-fb62-4a50-ad6d-040bd5716797'),'póliza acreditada obligatoria';
 UPDATE public.events SET metadata=jsonb_set(metadata,'{terms_validation,insurance,accredited}','true') WHERE id='408a8eb8-fb62-4a50-ad6d-040bd5716797';
 UPDATE public.events SET metadata=jsonb_set(metadata,'{terms_validation,insurance,insurer}','""') WHERE id='408a8eb8-fb62-4a50-ad6d-040bd5716797';
 ASSERT NOT public._trip_native_checkout_ready('408a8eb8-fb62-4a50-ad6d-040bd5716797'),'seguro acreditado obligatorio';
END $$;
DO $$ DECLARE rid uuid; mail text; c jsonb; BEGIN
 SELECT id,external_email INTO rid,mail FROM public.event_reservations WHERE event_id='408a8eb8-fb62-4a50-ad6d-040bd5716797' AND cancelled_at IS NULL LIMIT 1;
 UPDATE public.event_reservations SET access_token=repeat('c',48) WHERE id=rid;
 c:=public.submit_event_consumer_request('408a8eb8-fb62-4a50-ad6d-040bd5716797','baja',mail,'','',gen_random_uuid(),repeat('d',64),repeat('c',48));
 ASSERT (SELECT identity_state='enlace_validado' AND reservation_id=rid FROM public.event_consumer_requests WHERE id=(c->>'receipt_code')::uuid),'token propio';
 ASSERT public.get_trip_native_payment_context(rid,repeat('c',48))->>'payment_enabled'='false';
 ASSERT public._trip_native_due_amount(rid,'2026-11-28')=585000;
 ASSERT public._trip_native_due_amount(rid,'2026-12-15')=1267500;
 ASSERT public._trip_native_due_amount(rid,'2027-01-10')=1950000;
 BEGIN PERFORM public.get_trip_native_payment_context(rid,repeat('x',48)); RAISE EXCEPTION 'must fail'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SET ROLE anon;
SELECT set_config('test.actor','',false);
DO $$ DECLARE c jsonb; BEGIN
 ASSERT NOT has_table_privilege('anon','public.event_consumer_requests','SELECT');
 ASSERT NOT has_function_privilege('anon','public.admin_review_event_consumer_request(uuid,text,text,uuid)','EXECUTE');
 c:=public.submit_event_consumer_request('408a8eb8-fb62-4a50-ad6d-040bd5716797','baja','anon@example.invalid','','',gen_random_uuid(),repeat('e',64),NULL);
 ASSERT c->>'ok'='true','sin login ni motivo obligatorio';
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.event_consumer_requests)=0; END $$;
RESET ROLE;
SELECT 'PASS: private consumer intake, receipts, identity, RLS, idempotency, no cancellations/refunds, due amounts and mandatory insurance';
