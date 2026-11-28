CREATE FUNCTION public.qa_assisted(i integer,pkg uuid,n integer DEFAULT 1) RETURNS jsonb LANGUAGE plpgsql AS $$ DECLARE people jsonb;ev uuid;BEGIN
 SELECT event_id INTO ev FROM public.event_packages WHERE id=pkg;
 SELECT jsonb_agg(jsonb_build_object('firstName','Persona'||i,'lastName','QA'||j,'email','qa'||i||'-'||j||'@example.invalid')) INTO people FROM generate_series(1,n) j;
 RETURN public.submit_trip_assisted_booking(md5('booking:'||i)::uuid,repeat('a',64),ev,pkg,people,'contact'||i||'@example.invalid','+5491112345678','assisted-v1',true,false,'QA aislado');END $$;
DO $$ BEGIN
 BEGIN PERFORM public.qa_assisted(1,'00000000-0000-4000-8000-000000000050');RAISE EXCEPTION 'TEST: venta apagada aceptada';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
END $$;
UPDATE public.trip_capacity_pools SET assisted_sale_enabled=true,assisted_manual_payment_enabled=true,native_preparation_enabled=true;
UPDATE public.event_packages SET activo=true;
UPDATE public.events SET metadata=jsonb_build_object('assisted_sale',jsonb_build_object('account_id','977eccd7-9f06-4423-a5c0-508e35fdbded','transfer',jsonb_build_object('alias','granfondo.tc'),'terms',jsonb_build_object('version','assisted-v1','title','Condiciones de inscripción y reserva','text',repeat('Términos claros, sin descuento automático. ',10))));
SELECT public.qa_assisted(1,'00000000-0000-4000-8000-000000000050',2);
DO $$ DECLARE r record;b uuid:=md5('booking:1')::uuid;result jsonb;BEGIN
 SELECT * INTO r FROM public.event_reservations WHERE id=(SELECT reservation_id FROM public.trip_assisted_reservations WHERE booking_id=b AND attendee_index=0);
 IF r.amount_total<>1950000 OR r.amount_paid<>0 OR r.balance_due<>1950000 OR r.reservation_status<>'pendiente_pago' OR r.confirmed_at IS NOT NULL OR NOT r.accepted_terms OR r.alumno_id IS NOT NULL THEN RAISE EXCEPTION 'Alta o identidad incorrecta';END IF;
 IF (SELECT sum(amount) FROM public.reservation_installments WHERE reservation_id=r.id)<>1950000 OR (SELECT amount FROM public.reservation_installments WHERE reservation_id=r.id AND installment_type='sena')<>585000 OR (SELECT count(*) FROM public.reservation_installments WHERE reservation_id=r.id AND amount=682500 AND due_date IN ('2026-12-15','2027-01-10'))<>2 THEN RAISE EXCEPTION '30/35/35 incorrecto';END IF;
 result:=public.qa_assisted(1,'00000000-0000-4000-8000-000000000050',2);IF result->>'duplicate'<>'true' OR (SELECT count(*) FROM public.trip_assisted_reservations WHERE booking_id=b)<>2 THEN RAISE EXCEPTION 'Doble clic duplicó reservas';END IF;
 BEGIN PERFORM public.get_trip_assisted_booking(b,repeat('b',64));RAISE EXCEPTION 'TEST: secreto ajeno aceptado';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
 BEGIN UPDATE public.event_reservations SET amount_paid=585000 WHERE id=r.id;RAISE EXCEPTION 'TEST: pago falso aceptado';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
 BEGIN INSERT INTO public.reservation_payments(reservation_id,amount,currency,status) VALUES(r.id,585000,'ARS','validado');RAISE EXCEPTION 'TEST: insert directo aceptado';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
 BEGIN UPDATE public.event_reservations SET reservation_status='confirmada',confirmed_at=now() WHERE id=r.id;RAISE EXCEPTION 'TEST: confirmación sin seña';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
 BEGIN PERFORM public.admin_validate_trip_assisted_booking(b,'validación sin rol');RAISE EXCEPTION 'TEST: admin sin rol';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
END $$;
SET ROLE anon;
DO $$ BEGIN BEGIN PERFORM id FROM public.trip_assisted_bookings;RAISE EXCEPTION 'TEST: acceso anon permitido';EXCEPTION WHEN insufficient_privilege THEN NULL;END;END $$;
RESET ROLE;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',false);
SELECT public.admin_validate_trip_assisted_booking(md5('booking:1')::uuid,'Identidad, hotel y cuenta de Viajes comprobados');
SELECT public.admin_register_trip_assisted_payment(md5('booking:1')::uuid,md5('receipt:1')::uuid,1170000,'BANK-REAL-QA-1','transferencia',current_date,'Transferencia cotejada en cuenta Viajes aislada');
SELECT public.admin_register_trip_assisted_payment(md5('booking:1')::uuid,md5('receipt:1')::uuid,1170000,'BANK-REAL-QA-1','transferencia',current_date,'Reintento idempotente');
DO $$ DECLARE b uuid:=md5('booking:1')::uuid;r record;BEGIN
 IF (SELECT count(*) FROM public.reservation_payments)<>2 OR (SELECT sum(amount) FROM public.reservation_payments)<>1170000 OR (SELECT count(*) FROM public.trip_assisted_receipts)<>1 THEN RAISE EXCEPTION 'Duplicación de ingreso';END IF;
 FOR r IN SELECT er.* FROM public.event_reservations er JOIN public.trip_assisted_reservations l ON l.reservation_id=er.id WHERE l.booking_id=b LOOP
  IF r.amount_paid<>585000 OR r.balance_due<>1365000 OR r.reservation_status<>'confirmada' OR r.confirmed_at IS NULL OR (SELECT paid_amount FROM public.reservation_installments WHERE reservation_id=r.id AND installment_type='sena')<>585000 THEN RAISE EXCEPTION 'Ledger/seña/confirmación incorrectos';END IF;
 END LOOP;
 BEGIN PERFORM public.admin_register_trip_assisted_payment(b,md5('receipt:other')::uuid,1170000,'BANK-REAL-QA-1','transferencia',current_date,'Reuso inválido de banco');RAISE EXCEPTION 'TEST: referencia repetida aceptada';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
 IF (SELECT sum(amount) FROM public.reservation_payments)<>1170000 THEN RAISE EXCEPTION 'Rollback incompleto';END IF;
END $$;
-- Paid cancellation releases inventory but never refunds or deletes income.
SELECT public.admin_cancel_trip_assisted_booking(md5('booking:1')::uuid,'Baja aprobada, reintegro pendiente de revisión humana');
DO $$ BEGIN IF (SELECT sum(amount) FROM public.reservation_payments)<>1170000 THEN RAISE EXCEPTION 'Cancelación tocó dinero';END IF;END $$;
-- Expired unpaid reservations can be reclaimed atomically; old token cannot receive money.
SELECT public.qa_assisted(2,'00000000-0000-4000-8000-000000000010');
UPDATE public.trip_assisted_bookings SET expires_at=now()-interval '1 hour' WHERE id=md5('booking:2')::uuid;
SELECT public.qa_assisted(3,'00000000-0000-4000-8000-000000000010');
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=md5('booking:2')::uuid AND r.cancelled_at IS NOT NULL) THEN RAISE EXCEPTION 'Caducidad no libera';END IF;END $$;
-- Partial income does not confirm; later installments remain payable after initial reservation validity.
SELECT public.qa_assisted(4,'00000000-0000-4000-8000-000000000050');
SELECT public.admin_validate_trip_assisted_booking(md5('booking:4')::uuid,'Identidad y alojamiento comprobados QA');
SELECT public.admin_register_trip_assisted_payment(md5('booking:4')::uuid,md5('receipt:4a')::uuid,100,'BANK-QA-PARTIAL','transferencia',current_date,'Ingreso parcial comprobado QA');
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=md5('booking:4')::uuid AND (r.confirmed_at IS NOT NULL OR r.reservation_status<>'pendiente_pago')) THEN RAISE EXCEPTION 'Parcial confirmó cupo';END IF; END $$;
SELECT public.admin_register_trip_assisted_payment(md5('booking:4')::uuid,md5('receipt:4b')::uuid,584900,'BANK-QA-DEPOSIT','efectivo',current_date,'Seña completa comprobada QA');
UPDATE public.trip_assisted_bookings SET expires_at=now()-interval '1 hour' WHERE id=md5('booking:4')::uuid;
SELECT public.admin_register_trip_assisted_payment(md5('booking:4')::uuid,md5('receipt:4c')::uuid,682500,'BANK-QA-INSTALLMENT','transferencia',current_date,'Cuota real comprobada después de confirmar');
DO $$ DECLARE rid uuid;BEGIN
 SELECT reservation_id INTO rid FROM public.trip_assisted_reservations WHERE booking_id=md5('booking:4')::uuid;
 IF (SELECT amount_paid FROM public.event_reservations WHERE id=rid)<>1267500 OR (SELECT balance_due FROM public.event_reservations WHERE id=rid)<>682500 THEN RAISE EXCEPTION 'Cuotas posteriores incorrectas';END IF;
 BEGIN UPDATE public.event_reservations SET payment_status='pago_validado' WHERE id=rid;RAISE EXCEPTION 'TEST: etiqueta pagada falsa';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
 BEGIN UPDATE public.event_reservations SET terminos_snapshot='{}' WHERE id=rid;RAISE EXCEPTION 'TEST: aceptación reescrita';EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE;END IF;END;
END $$;
SELECT public.admin_cancel_trip_assisted_booking(md5('booking:4')::uuid,'Baja auditada, sin modificar dinero');
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000002',false);
SET ROLE authenticated;
DO $$ BEGIN IF (SELECT count(*) FROM public.trip_assisted_bookings)<>0 OR (SELECT count(*) FROM public.trip_assisted_receipts)<>0 THEN RAISE EXCEPTION 'Alumno accede a reservas/recibos ajenos';END IF;END $$;
RESET ROLE;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',false);
-- Other events keep the historical payment behavior and are not put in the assisted pool.
INSERT INTO public.events(id) VALUES('00000000-0000-4000-8000-000000009999');
INSERT INTO public.event_reservations(id,event_id,amount_total,amount_paid,balance_due) VALUES('00000000-0000-4000-8000-000000009998','00000000-0000-4000-8000-000000009999',100,0,100);
INSERT INTO public.reservation_payments(reservation_id,amount,currency,status) VALUES('00000000-0000-4000-8000-000000009998',10,'ARS','informado');
SELECT 'assisted SQL regression OK';
