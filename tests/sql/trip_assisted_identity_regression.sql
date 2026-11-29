-- Executed after old regressions, before the capacity-filling concurrency suite.
BEGIN;
INSERT INTO public.alumnos(id,nombre,apellido,email,user_id) VALUES('00000000-0000-4000-8000-000000000077','Alumna','QA','holder@example.invalid','00000000-0000-4000-8000-000000000078');
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000078',true);
-- The duplicate/occupancy checks and all native quota guards run unchanged.
SELECT public.submit_trip_assisted_booking('00000000-0000-4000-8000-000000000079',repeat('c',64),'408a8eb8-fb62-4a50-ad6d-040bd5716797','00000000-0000-4000-8000-000000000050','[{"firstName":"Alumna","lastName":"QA","email":"holder@example.invalid"},{"firstName":"Invitado","lastName":"QA","email":"guest@example.invalid"}]','holder@example.invalid','1123456789','assisted-v1',true,false,'Identidad aislada');
DO $$ DECLARE rid uuid;guest uuid;v jsonb;BEGIN
 SELECT reservation_id INTO rid FROM public.trip_assisted_reservations WHERE booking_id='00000000-0000-4000-8000-000000000079' AND attendee_index=0;
 SELECT reservation_id INTO guest FROM public.trip_assisted_reservations WHERE booking_id='00000000-0000-4000-8000-000000000079' AND attendee_index=1;
 IF NOT EXISTS(SELECT 1 FROM public.event_reservations WHERE id=rid AND alumno_id='00000000-0000-4000-8000-000000000077' AND external_participant_id IS NULL AND (terminos_snapshot->>'identity_verified')::boolean) THEN RAISE EXCEPTION 'Verified holder not linked';END IF;
 IF EXISTS(SELECT 1 FROM public.event_external_participants WHERE email='holder@example.invalid') THEN RAISE EXCEPTION 'Duplicate holder client';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.event_reservations WHERE id=guest AND alumno_id IS NULL AND external_participant_id IS NOT NULL AND NOT (terminos_snapshot->>'identity_verified')::boolean) THEN RAISE EXCEPTION 'Guest was linked by email';END IF;
 v:=public.get_my_trip_assisted_reservation(rid);
 IF jsonb_array_length(v->'reservations')<>1 OR v->'reservations'->0->>'id'<>rid::text OR v->'transfer'<>'null'::jsonb THEN RAISE EXCEPTION 'Owner leaks companions or unvalidated transfer';END IF;
 IF public._trip_assisted_verified_holder('holder@example.invalid',1) IS NOT NULL OR public._trip_assisted_verified_holder('another@example.invalid',0) IS NOT NULL THEN RAISE EXCEPTION 'Declared email gains another identity'; END IF;
 BEGIN PERFORM public.get_my_trip_assisted_reservation(guest);RAISE EXCEPTION 'TEST: companion visible';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',true);
SELECT public.admin_validate_trip_assisted_booking('00000000-0000-4000-8000-000000000079','Validación ficticia de identidad y alojamiento');
SELECT public.admin_register_trip_assisted_payment('00000000-0000-4000-8000-000000000079','00000000-0000-4000-8000-000000000080',1170000,'ISOLATED-IDENTITY-ONLY','transferencia',current_date,'Ingreso ficticio solo en base descartable');
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.reservation_payments p JOIN public.event_reservations r ON r.id=p.reservation_id WHERE r.alumno_id='00000000-0000-4000-8000-000000000077' AND p.alumno_id=r.alumno_id AND p.amount=585000 AND r.balance_due=1365000) THEN RAISE EXCEPTION 'Native ledger ownership lost';END IF;
END $$;
-- Alias session must reuse the same canonical reservation, not create a client.
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000088',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE rid uuid;v jsonb;BEGIN
 SELECT id INTO rid FROM public.event_reservations WHERE alumno_id='00000000-0000-4000-8000-000000000077';
 IF rid IS NULL THEN RAISE EXCEPTION 'Mis Reservas RLS missing';END IF;
 v:=public.get_my_reservation(rid);
 IF v->>'alumno_id'<>'00000000-0000-4000-8000-000000000077' THEN RAISE EXCEPTION 'Alias bridge inaccessible';END IF;
 IF (SELECT count(*) FROM public.reservation_installments WHERE reservation_id=rid)<>3 OR (SELECT sum(amount) FROM public.reservation_payments WHERE reservation_id=rid)<>585000 THEN RAISE EXCEPTION 'Alias native installments/payments not readable';END IF;
 IF jsonb_array_length(public.get_my_trip_assisted_reservation(rid)->'reservations')<>1 THEN RAISE EXCEPTION 'Owner receipt not scoped';END IF;
 IF has_function_privilege('authenticated','public._trip_assisted_verified_holder(text,integer)','execute') OR has_function_privilege('anon','public.get_my_trip_assisted_reservation(uuid)','execute') OR has_function_privilege('anon','public._trip_native_payment_closed()','execute') THEN RAISE EXCEPTION 'Internal authority exposed';END IF;
END $$;
RESET ROLE;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000089',true);
DO $$ BEGIN
 BEGIN PERFORM public.get_my_trip_assisted_reservation((SELECT reservation_id FROM public.trip_assisted_reservations WHERE booking_id='00000000-0000-4000-8000-000000000079' AND attendee_index=0));RAISE EXCEPTION 'TEST: unrelated owner access';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF public._trip_assisted_verified_holder('holder@example.invalid',0) IS NOT NULL THEN RAISE EXCEPTION 'Unrelated account linked'; END IF;
END $$;
SELECT set_config('test.actor','',true);
DO $$ BEGIN IF public._trip_assisted_verified_holder('holder@example.invalid',0) IS NOT NULL THEN RAISE EXCEPTION 'Anonymous identity linked';END IF;END $$;
ROLLBACK;
