-- Reapertura individual de reservas asistidas vencidas: datos inventados, sin producción.
BEGIN;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',false);
SELECT public.qa_assisted(901,'00000000-0000-4000-8000-000000000050');
SELECT public.qa_assisted(903,'00000000-0000-4000-8000-000000000050');
SELECT public.qa_assisted(904,'00000000-0000-4000-8000-000000000050');
UPDATE public.trip_assisted_bookings SET expires_at=now()-interval '1 minute' WHERE id IN (md5('booking:901')::uuid,md5('booking:904')::uuid);
SELECT public.qa_assisted(902,'00000000-0000-4000-8000-000000000050'); -- nueva venta: cancela vencidas sin pagos
SELECT public.admin_cancel_trip_assisted_booking(md5('booking:903')::uuid,'Cancelación administrativa aislada');
CREATE FUNCTION pg_temp.must_fail(q text,expected text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
 BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%'||expected||'%' THEN RAISE EXCEPTION 'TEST: error inesperado: %',SQLERRM; END IF; RETURN; END;
 RAISE EXCEPTION 'TEST: debió fallar: %',q; END $$;
DO $$ DECLARE b uuid:=md5('booking:901')::uuid;rid uuid;h text;j jsonb;cap integer; BEGIN
 SELECT reservation_id INTO rid FROM public.trip_assisted_reservations WHERE booking_id=b;
 IF (SELECT reservation_status FROM public.event_reservations WHERE id=rid)<>'cancelada' OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_history WHERE booking_id=b AND action='vigencia_vencida') THEN RAISE EXCEPTION 'TEST: fixture no venció'; END IF;
 SELECT md5(string_agg(i::text,'|' ORDER BY i.id)) INTO h FROM public.reservation_installments i WHERE reservation_id=rid;
 cap:=(public.get_trip_request_capacity('408a8eb8-fb62-4a50-ad6d-040bd5716797','00000000-0000-4000-8000-000000000050')->>'remaining')::integer;
 -- Sin autorización: ni la función ni un UPDATE directo ni el contexto forjado reactivan.
 PERFORM pg_temp.must_fail(format('SELECT public._trip_assisted_reopen_expired(%L)',b),'sin autorización');
 PERFORM pg_temp.must_fail(format('UPDATE public.event_reservations SET reservation_status=''pendiente_pago'',estado=''pendiente_pago'',cancelled_at=NULL WHERE id=%L',rid),'No se reactiva');
 PERFORM set_config('app.trip_assisted','reopen:'||b,true);
 PERFORM pg_temp.must_fail(format('UPDATE public.event_reservations SET reservation_status=''pendiente_pago'',estado=''pendiente_pago'',cancelled_at=NULL WHERE id=%L',rid),'No se reactiva');
 PERFORM set_config('app.trip_assisted','',true);
 INSERT INTO public.trip_assisted_reopen_authorizations(booking_id,authority,reason) VALUES(b,'Autoridad ficticia QA','Reapertura ficticia aislada');
 -- Con autorización, el contexto solo admite volver a pendiente de seña (nunca confirmar).
 PERFORM set_config('app.trip_assisted','reopen:'||b,true);
 PERFORM pg_temp.must_fail(format('UPDATE public.event_reservations SET reservation_status=''confirmada'',estado=''confirmada'',cancelled_at=NULL,confirmed_at=now() WHERE id=%L',rid),'No se reactiva');
 PERFORM set_config('app.trip_assisted','',true);
 -- Sin cupo: bloquea.
 UPDATE public.trip_capacity_events SET commercial_cap=(SELECT count(*) FROM public.event_reservations WHERE event_id='408a8eb8-fb62-4a50-ad6d-040bd5716797' AND cancelled_at IS NULL AND reservation_status NOT IN ('cancelada','rechazada')) WHERE event_id='408a8eb8-fb62-4a50-ad6d-040bd5716797';
 PERFORM pg_temp.must_fail(format('SELECT public._trip_assisted_reopen_expired(%L)',b),'No hay plazas');
 UPDATE public.trip_capacity_events SET commercial_cap=30 WHERE event_id='408a8eb8-fb62-4a50-ad6d-040bd5716797';
 j:=public._trip_assisted_reopen_expired(b);
 IF (j->>'capacity_remaining_after')::integer<>cap-1 THEN RAISE EXCEPTION 'TEST: cupo no descontado'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.event_reservations WHERE id=rid AND reservation_status='pendiente_pago' AND estado='pendiente_pago' AND cancelled_at IS NULL AND confirmed_at IS NULL AND amount_paid=0 AND payment_status='no_informado') THEN RAISE EXCEPTION 'TEST: estado reabierto incorrecto'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trip_assisted_bookings WHERE id=b AND validated_at IS NULL AND validated_by IS NULL AND expires_at>now()+interval '47 hours') THEN RAISE EXCEPTION 'TEST: validación inventada o vigencia incorrecta'; END IF;
 IF h IS DISTINCT FROM (SELECT md5(string_agg(i::text,'|' ORDER BY i.id)) FROM public.reservation_installments i WHERE reservation_id=rid) THEN RAISE EXCEPTION 'TEST: cuotas alteradas'; END IF;
 IF EXISTS(SELECT 1 FROM public.reservation_payments WHERE reservation_id=rid) OR EXISTS(SELECT 1 FROM public.trip_assisted_receipts WHERE booking_id=b) THEN RAISE EXCEPTION 'TEST: pago creado'; END IF;
 IF (SELECT count(*) FROM public.trip_assisted_history WHERE booking_id=b AND action='reapertura_administrativa' AND details->>'identity_verified'='false')<>1 OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_reopen_authorizations WHERE booking_id=b AND used_at IS NOT NULL AND audit IS NOT NULL) THEN RAISE EXCEPTION 'TEST: auditoría incompleta'; END IF;
 IF (SELECT count(*) FROM public.trip_assisted_reservations WHERE booking_id=b)<>1 THEN RAISE EXCEPTION 'TEST: reserva duplicada'; END IF;
 -- Un solo uso.
 PERFORM pg_temp.must_fail(format('SELECT public._trip_assisted_reopen_expired(%L)',b),'sin autorización');
 -- La transferencia sigue sin habilitarse hasta la validación administrativa.
 j:=public.admin_get_trip_assisted_booking(b);
 IF coalesce(j->>'validated','false')='true' OR j->>'validated_at' IS NOT NULL THEN RAISE EXCEPTION 'TEST: recibo muestra validación'; END IF;
 -- El circuito normal continúa: validar y acreditar la seña confirma.
 PERFORM public.admin_validate_trip_assisted_booking(b,'Constancia administrativa ficticia');
 j:=public.admin_register_trip_assisted_payment(b,md5('receipt:901')::uuid,585000,'QA-REOPEN-DEPOSIT','transferencia',current_date,'Seña ficticia tras reapertura');
 IF j->'reservations'->0->>'status'<>'confirmada' THEN RAISE EXCEPTION 'TEST: seña tras reapertura no confirmó: %',j->'reservations'->0; END IF;
END $$;
-- Cancelación administrativa: no se reabre aunque exista autorización.
INSERT INTO public.trip_assisted_reopen_authorizations(booking_id,authority,reason) VALUES(md5('booking:903')::uuid,'Autoridad ficticia QA','Intento sobre cancelación administrativa');
SELECT pg_temp.must_fail(format('SELECT public._trip_assisted_reopen_expired(%L)',md5('booking:903')::uuid),'vigencia vencida');
-- Duplicado: la misma persona ya reservó de nuevo en fechas superpuestas.
SELECT public.submit_trip_assisted_booking(md5('booking:904-dup')::uuid,repeat('b',64),'408a8eb8-fb62-4a50-ad6d-040bd5716797','00000000-0000-4000-8000-000000000050',jsonb_build_array(jsonb_build_object('firstName','Persona904','lastName','QA1','email','qa904-1@example.invalid')),'contact904@example.invalid','+5491112345678','assisted-v1',true,false,'QA duplicado');
INSERT INTO public.trip_assisted_reopen_authorizations(booking_id,authority,reason) VALUES(md5('booking:904')::uuid,'Autoridad ficticia QA','Intento con persona duplicada');
SELECT pg_temp.must_fail(format('SELECT public._trip_assisted_reopen_expired(%L)',md5('booking:904')::uuid),'otra reserva activa');
-- Vigente (no cancelada): no aplica.
INSERT INTO public.trip_assisted_reopen_authorizations(booking_id,authority,reason) VALUES(md5('booking:902')::uuid,'Autoridad ficticia QA','Intento sobre reserva vigente');
SELECT pg_temp.must_fail(format('SELECT public._trip_assisted_reopen_expired(%L)',md5('booking:902')::uuid),'vigencia vencida');
-- Clientes no pueden ejecutar ni autorizar.
DO $$ BEGIN IF has_function_privilege('authenticated','public._trip_assisted_reopen_expired(uuid)','EXECUTE') OR has_function_privilege('anon','public._trip_assisted_reopen_expired(uuid)','EXECUTE') OR has_table_privilege('authenticated','public.trip_assisted_reopen_authorizations','INSERT') OR has_table_privilege('anon','public.trip_assisted_reopen_authorizations','SELECT') THEN RAISE EXCEPTION 'TEST: permisos abiertos'; END IF; END $$;
SELECT 'REOPEN: sin autorización, UPDATE directo, contexto forjado, confirmación directa, sin cupo, un solo uso, cuotas intactas, sin pagos, sin validación, auditoría, circuito posterior, cancelación administrativa, duplicado, vigente y permisos OK';
ROLLBACK;
