-- Venta asistida con pago directo (sin validación previa ni vencimiento): datos inventados, sin producción.
BEGIN;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',false);
CREATE FUNCTION pg_temp.must_fail(q text,expected text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
 BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%'||expected||'%' THEN RAISE EXCEPTION 'TEST: error inesperado: %',SQLERRM; END IF; RETURN; END;
 RAISE EXCEPTION 'TEST: debió fallar: %',q; END $$;
-- Con la opción apagada se conserva el circuito anterior: sin validación no hay instrucciones ni ingreso.
SELECT public.qa_assisted(920,'00000000-0000-4000-8000-000000000050');
DO $$ DECLARE b uuid:=md5('booking:920')::uuid;j jsonb; BEGIN
 j:=public.admin_get_trip_assisted_booking(b);
 IF j->'transfer'<>'null'::jsonb OR (j->>'requires_validation')::boolean IS NOT TRUE OR (j->>'no_expiry')::boolean THEN RAISE EXCEPTION 'TEST: modo anterior alterado: %',j-'reservations'-'terms'; END IF;
 PERFORM pg_temp.must_fail(format('SELECT public.admin_register_trip_assisted_payment(%L,%L,585000,''QA-OFF-1'',''transferencia'',current_date,''Ingreso ficticio'')',b,md5('receipt:920')::uuid),'Validá identidad');
 IF (public.admin_trip_assisted_mode('408a8eb8-fb62-4a50-ad6d-040bd5716797')->>'requires_validation')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'TEST: modo admin'; END IF;
END $$;
UPDATE public.trip_capacity_pools SET assisted_direct_payment=true;
SELECT public.qa_assisted(921,'00000000-0000-4000-8000-000000000050');
DO $$ DECLARE b uuid:=md5('booking:921')::uuid;b0 uuid:=md5('booking:920')::uuid;rid uuid;j jsonb;o jsonb;bk record;cap integer; BEGIN
 SELECT reservation_id INTO rid FROM public.trip_assisted_reservations WHERE booking_id=b;
 SELECT * INTO bk FROM public.trip_assisted_bookings WHERE id=b;
 j:=public.admin_get_trip_assisted_booking(b);
 -- Instrucciones inmediatas, sin simular validación ni identidad.
 IF j->'transfer'->>'alias'<>'granfondo.tc' OR (j->>'validated')::boolean OR (j->>'requires_validation')::boolean OR (j->>'no_expiry')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'TEST: instrucciones no inmediatas: %',j-'reservations'-'terms'; END IF;
 IF bk.validated_at IS NOT NULL OR bk.validated_by IS NOT NULL OR bk.validation_note IS NOT NULL THEN RAISE EXCEPTION 'TEST: validación simulada'; END IF;
 IF (SELECT (terminos_snapshot->>'identity_verified')::boolean FROM public.event_reservations WHERE id=rid) THEN RAISE EXCEPTION 'TEST: identidad simulada'; END IF;
 IF bk.expires_at<>(SELECT ((check_out+1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires') FROM public.trip_capacity_events WHERE event_id=bk.event_id) THEN RAISE EXCEPTION 'TEST: fecha técnica %',bk.expires_at; END IF;
 IF (SELECT reservation_status FROM public.event_reservations WHERE id=rid)<>'pendiente_pago' OR (SELECT confirmed_at FROM public.event_reservations WHERE id=rid) IS NOT NULL THEN RAISE EXCEPTION 'TEST: confirmó sin pago'; END IF;
 o:=public.get_trip_assisted_offer('408a8eb8-fb62-4a50-ad6d-040bd5716797','00000000-0000-4000-8000-000000000050');
 IF (o->>'no_expiry')::boolean IS NOT TRUE OR (o->>'requires_validation')::boolean THEN RAISE EXCEPTION 'TEST: oferta %',o-'terms'; END IF;
 -- Sin vencimiento: una reserva con fecha pasada no se cancela al entrar una venta nueva, y conserva su cupo.
 UPDATE public.trip_assisted_bookings SET expires_at=now()-interval '1 day' WHERE id IN (b,b0);
 cap:=(public.get_trip_request_capacity('408a8eb8-fb62-4a50-ad6d-040bd5716797','00000000-0000-4000-8000-000000000050')->>'remaining')::integer;
 PERFORM public.qa_assisted(922,'00000000-0000-4000-8000-000000000050');
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id IN (b,b0) AND r.reservation_status<>'pendiente_pago') OR EXISTS(SELECT 1 FROM public.trip_assisted_history WHERE booking_id IN (b,b0) AND action='vigencia_vencida') THEN RAISE EXCEPTION 'TEST: canceló por vigencia'; END IF;
 IF (public.get_trip_request_capacity('408a8eb8-fb62-4a50-ad6d-040bd5716797','00000000-0000-4000-8000-000000000050')->>'remaining')::integer<>cap-1 THEN RAISE EXCEPTION 'TEST: cupo no descontado'; END IF;
 j:=public.admin_get_trip_assisted_booking(b);
 IF j->'transfer'->>'alias'<>'granfondo.tc' THEN RAISE EXCEPTION 'TEST: instrucciones ocultas por fecha'; END IF;
 -- Duplicado de persona en fechas superpuestas sigue bloqueado.
 PERFORM pg_temp.must_fail($q$SELECT public.submit_trip_assisted_booking(md5('booking:921-dup')::uuid,repeat('b',64),'408a8eb8-fb62-4a50-ad6d-040bd5716797','00000000-0000-4000-8000-000000000050',jsonb_build_array(jsonb_build_object('firstName','Persona921','lastName','QA1','email','qa921-1@example.invalid')),'contact921@example.invalid','+5491112345678','assisted-v1',true,false,'QA duplicado')$q$,'fechas superpuestas');
 -- La confirmación directa sin dinero sigue prohibida.
 PERFORM set_config('app.trip_assisted',b::text,true);
 PERFORM pg_temp.must_fail(format('UPDATE public.event_reservations SET reservation_status=''confirmada'',estado=''confirmada'',confirmed_at=now() WHERE id=%L',rid),'Confirmación exige');
 PERFORM set_config('app.trip_assisted','',true);
 -- Ingreso parcial menor a la seña: no confirma.
 j:=public.admin_register_trip_assisted_payment(b,md5('receipt:921a')::uuid,100000,'QA-DIRECT-PARTIAL','transferencia',current_date,'Ingreso parcial ficticio');
 IF j->'reservations'->0->>'status'<>'pendiente_pago' OR (j->'reservations'->0->>'paid')::numeric<>100000 THEN RAISE EXCEPTION 'TEST: parcial confirmó: %',j->'reservations'->0; END IF;
 -- Idempotencia del mismo recibo.
 j:=public.admin_register_trip_assisted_payment(b,md5('receipt:921a')::uuid,100000,'QA-DIRECT-PARTIAL','transferencia',current_date,'Ingreso parcial ficticio');
 IF (j->>'duplicate')::boolean IS NOT TRUE OR (SELECT count(*) FROM public.reservation_payments WHERE reservation_id=rid)<>1 THEN RAISE EXCEPTION 'TEST: recibo duplicado'; END IF;
 -- Completa la seña: confirma por pago acreditado, sin validación administrativa.
 j:=public.admin_register_trip_assisted_payment(b,md5('receipt:921b')::uuid,485000,'QA-DIRECT-REST','transferencia',current_date,'Resto de seña ficticio');
 IF j->'reservations'->0->>'status'<>'confirmada' OR (SELECT validated_at FROM public.trip_assisted_bookings WHERE id=b) IS NOT NULL OR (SELECT validated_by FROM public.trip_assisted_bookings WHERE id=b) IS NOT NULL THEN RAISE EXCEPTION 'TEST: seña no confirmó o simuló validación: %',j->'reservations'->0; END IF;
 -- Cancelada: sin instrucciones ni ingresos.
 PERFORM public.admin_cancel_trip_assisted_booking(b0,'Cancelación administrativa aislada');
 j:=public.admin_get_trip_assisted_booking(b0);
 IF j->'transfer'<>'null'::jsonb THEN RAISE EXCEPTION 'TEST: cancelada con instrucciones'; END IF;
 PERFORM pg_temp.must_fail(format('SELECT public.admin_register_trip_assisted_payment(%L,%L,585000,''QA-CANCELLED'',''transferencia'',current_date,''Ingreso ficticio'')',b0,md5('receipt:920c')::uuid),'cancelada');
END $$;
-- Sin cupo: una venta nueva se rechaza aunque las instrucciones sean inmediatas.
DO $$ BEGIN UPDATE public.trip_capacity_pools SET total_capacity=(SELECT count(*) FROM public.event_reservations WHERE cancelled_at IS NULL AND reservation_status NOT IN ('cancelada','rechazada'));
 PERFORM pg_temp.must_fail($q$SELECT public.qa_assisted(923,'00000000-0000-4000-8000-000000000050')$q$,'plazas');
 IF EXISTS(SELECT 1 FROM public.trip_assisted_bookings WHERE id=md5('booking:923')::uuid) THEN RAISE EXCEPTION 'TEST: reserva creada sin cupo'; END IF; END $$;
-- Permisos.
DO $$ BEGIN IF has_function_privilege('anon','public.admin_trip_assisted_mode(uuid)','EXECUTE') OR has_function_privilege('authenticated','public._trip_assisted_expiry(uuid,uuid)','EXECUTE') OR has_function_privilege('anon','public._trip_assisted_expiry(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'TEST: permisos abiertos'; END IF; END $$;
SELECT 'DIRECT: modo anterior intacto, instrucciones inmediatas, sin validación ni identidad simuladas, sin vencimiento, cupo, duplicado, confirmación solo por pago, parcial, idempotencia, cancelada, sin cupo y permisos OK';
ROLLBACK;
