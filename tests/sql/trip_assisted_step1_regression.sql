BEGIN;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',false);
-- Concrete Mini individual contract: 1,340,000, deposit 402,000, two 469,000 installments.
UPDATE public.event_packages SET precio=1340000 WHERE id='00000000-0000-4000-8000-000000000020';
SELECT public.qa_assisted(801,'00000000-0000-4000-8000-000000000020');
DO $$ DECLARE b uuid:=md5('booking:801')::uuid;j jsonb;expiry timestamptz;rid uuid; BEGIN
 SELECT expires_at INTO expiry FROM public.trip_assisted_bookings WHERE id=b;
 SELECT reservation_id INTO rid FROM public.trip_assisted_reservations WHERE booking_id=b;
 j:=public.admin_validate_trip_assisted_booking(b,'Identidad, disponibilidad y cuenta comprobadas');
 IF j->'reservations'->0->>'paid'<>'0' OR j->'reservations'->0->>'status'<>'pendiente_pago' OR (j->'reservations'->0->>'due_now')::numeric<>402000 THEN RAISE EXCEPTION 'Validación inventó ingreso o exigible Mini incorrecto'; END IF;
 IF (SELECT expires_at FROM public.trip_assisted_bookings WHERE id=b) IS DISTINCT FROM expiry THEN RAISE EXCEPTION 'Validación extendió vigencia'; END IF;
 PERFORM public.admin_validate_trip_assisted_booking(b,'Reintento con validación ya registrada');
 IF (SELECT count(*) FROM public.trip_assisted_history WHERE booking_id=b AND action='validacion_administrativa')<>1 THEN RAISE EXCEPTION 'Validación duplicada'; END IF;
 j:=public.admin_register_trip_assisted_payment(b,md5('receipt:801a')::uuid,100000,'QA-MINI-PARTIAL','transferencia',current_date,'Ingreso parcial real aislado');
 IF (j->'reservations'->0->>'due_now')::numeric<>302000 OR j->'reservations'->0->>'status'<>'pendiente_pago' THEN RAISE EXCEPTION 'Parcial incorrecto'; END IF;
 j:=public.admin_register_trip_assisted_payment(b,md5('receipt:801b')::uuid,302000,'QA-MINI-DEPOSIT','transferencia',current_date,'Resto seña real aislado');
 IF j->'reservations'->0->>'status'<>'confirmada' OR (j->'reservations'->0->>'balance')::numeric<>938000 THEN RAISE EXCEPTION 'Seña Mini no confirmó o saldo incorrecto'; END IF;
 IF (SELECT count(*) FROM public.reservation_installments WHERE reservation_id=rid AND amount=469000 AND paid_amount=0)<>2 THEN RAISE EXCEPTION 'Cuotas Mini cambiadas'; END IF;
 j:=public.admin_register_trip_assisted_payment(b,md5('receipt:801c')::uuid,938000,'QA-MINI-BALANCE','efectivo',current_date,'Saldo completo real aislado');
 IF (j->'reservations'->0->>'due_now')::numeric IS DISTINCT FROM 0 OR (j->'reservations'->0->>'balance')::numeric<>0 OR j->'reservations'->0->>'status'<>'confirmada' THEN RAISE EXCEPTION 'REPRO: pago total no confirma/NULL'; END IF;
 IF EXISTS(SELECT 1 FROM public.facturacion_cola WHERE referencia_id IN (SELECT payment_id FROM public.trip_assisted_receipt_allocations WHERE reservation_id=rid) AND (auto_estado<>'manual' OR pagado_at IS NULL)) THEN RAISE EXCEPTION 'Ingreso manual habilitó emisión automática o perdió pago real'; END IF;
END $$;
-- Full total payment must confirm even when every installment is now paid (native helper returns NULL).
SELECT public.qa_assisted(802,'00000000-0000-4000-8000-000000000050');
SELECT public.admin_validate_trip_assisted_booking(md5('booking:802')::uuid,'Validación administrativa Full aislada');
SELECT public.admin_register_trip_assisted_payment(md5('booking:802')::uuid,md5('receipt:802')::uuid,1950000,'QA-FULL-TOTAL','transferencia',current_date,'Ingreso total Full aislado');
DO $$ DECLARE j jsonb; BEGIN
 j:=public.admin_get_trip_assisted_booking(md5('booking:802')::uuid);
 IF j->'reservations'->0->>'status'<>'confirmada' OR (j->'reservations'->0->>'due_now')::numeric IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Full total sigue pendiente/NULL'; END IF;
END $$;
-- Expiry/cancellation: rejection preserves payments, no validation, extension or reactivation.
SELECT public.qa_assisted(803,'00000000-0000-4000-8000-000000000050');
UPDATE public.trip_assisted_bookings SET expires_at=now()-interval '1 minute' WHERE id=md5('booking:803')::uuid;
DO $$ DECLARE b uuid:=md5('booking:803')::uuid;BEGIN
 BEGIN PERFORM public.admin_validate_trip_assisted_booking(b,'Validar vencida prohibido'); RAISE EXCEPTION 'TEST: vencida validada'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' OR SQLERRM NOT LIKE '%venció%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.admin_register_trip_assisted_payment(b,gen_random_uuid(),585000,'QA-EXPIRED','transferencia',current_date,'Intento ingreso vencido'); RAISE EXCEPTION 'TEST: vencida acreditada'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' OR SQLERRM NOT LIKE '%vigencia%' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_receipts WHERE booking_id=b) THEN RAISE EXCEPTION 'Ingreso creado vencida'; END IF;
END $$;
SELECT public.admin_cancel_trip_assisted_booking(md5('booking:803')::uuid,'Cancelación aislada para prueba');
DO $$ BEGIN
 BEGIN PERFORM public.admin_validate_trip_assisted_booking(md5('booking:803')::uuid,'Validar cancelada prohibido'); RAISE EXCEPTION 'TEST: cancelada validada'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' OR SQLERRM NOT LIKE '%cancelada%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 BEGIN PERFORM public.admin_get_trip_assisted_booking(md5('booking:801')::uuid); RAISE EXCEPTION 'TEST: alumno lee admin'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' OR SQLERRM NOT LIKE '%administración%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.admin_register_trip_assisted_payment(md5('booking:801')::uuid,gen_random_uuid(),1,'QA-UNAUTHORIZED','transferencia',current_date,'Alumno no autorizado'); RAISE EXCEPTION 'TEST: alumno acredita'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' OR SQLERRM NOT LIKE '%administración%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',false);
-- Non-assisted event remains unchanged, including its existing automatic billing queue behavior.
INSERT INTO public.reservation_payments(reservation_id,amount,currency,status) VALUES('00000000-0000-4000-8000-000000009998',10,'ARS','validado');
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.facturacion_cola WHERE referencia_id IN (SELECT id FROM public.reservation_payments WHERE reservation_id='00000000-0000-4000-8000-000000009998') AND auto_estado='pendiente') THEN RAISE EXCEPTION 'Otro evento modificado'; END IF; END $$;
SELECT 'STEP1: Mini 1340000/402000/469000x2, validación sin pago/vigencia, parcial, total Full/Mini, permisos, vencida/cancelada, facturación manual e aislamiento OK';

ROLLBACK;
