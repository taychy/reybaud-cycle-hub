BEGIN;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',true);
SELECT public.admin_prepare_shared_trip_rooms('408a8eb8-fb62-4a50-ad6d-040bd5716797');
SELECT public.admin_prepare_shared_trip_rooms('5380df24-6bbf-4d25-81cd-a1ab2b41bd94');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.event_rooms)<>23 OR (SELECT sum(capacidad) FROM public.event_rooms)<>39 THEN RAISE EXCEPTION 'TEST: duplicated shared rooms'; END IF;
 IF (SELECT count(*) FROM public.event_rooms WHERE tipo='individual')<>10 OR (SELECT count(*) FROM public.event_rooms WHERE tipo='doble')<>10 OR (SELECT count(*) FROM public.event_rooms WHERE tipo='cabana' AND capacidad=3)<>3 THEN RAISE EXCEPTION 'TEST: wrong type distribution'; END IF;
 IF EXISTS(SELECT 1 FROM public.event_room_assignments) THEN RAISE EXCEPTION 'TEST: initialization assigned companions'; END IF;
END $$;
SELECT public.qa_assisted(500,'00000000-0000-4000-8000-000000000050',2);
SELECT public.qa_assisted(501,'00000000-0000-4000-8000-000000000060',1);
DO $$ DECLARE h uuid; rid uuid; mini uuid; BEGIN
 SELECT id INTO h FROM public.event_rooms WHERE tipo='doble' ORDER BY sort_order LIMIT 1;
 FOR rid IN SELECT reservation_id FROM public.trip_assisted_reservations WHERE booking_id=md5('booking:500')::uuid LOOP PERFORM public.admin_assign_shared_trip_room(rid,h,'Compañeros cotejados manualmente QA aislado'); END LOOP;
 SELECT reservation_id INTO mini FROM public.trip_assisted_reservations WHERE booking_id=md5('booking:501')::uuid;
 BEGIN PERFORM public.admin_assign_shared_trip_room(mini,h,'No debe caber tercera persona'); RAISE EXCEPTION 'TEST: overbooked double'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.admin_assign_shared_trip_room(mini,(SELECT id FROM public.event_rooms WHERE tipo='individual' LIMIT 1),'No debe cambiar modalidad'); RAISE EXCEPTION 'TEST: type mismatch'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE; END IF; END;
END $$;
SELECT public.admin_cancel_trip_assisted_booking(md5('booking:500')::uuid,'Baja aislada libera unidad sin dinero ni ventas');
DO $$ DECLARE h uuid; rid uuid; result jsonb; BEGIN
 SELECT id INTO h FROM public.event_rooms WHERE tipo='doble' ORDER BY sort_order LIMIT 1;
 IF EXISTS(SELECT 1 FROM public.event_room_assignments WHERE room_id=h) THEN RAISE EXCEPTION 'TEST: cancellation retained room'; END IF;
 SELECT reservation_id INTO rid FROM public.trip_assisted_reservations WHERE booking_id=md5('booking:501')::uuid;
 PERFORM public.admin_assign_shared_trip_room(rid,h,'Mini usa la misma unidad después de baja QA');
 result:=public.admin_shared_trip_rooming('5380df24-6bbf-4d25-81cd-a1ab2b41bd94');
 IF jsonb_array_length(result->'rooms')<>23 OR jsonb_array_length(result->'nights')<>6 OR result->'nights'->>5<>'2027-01-23' THEN RAISE EXCEPTION 'TEST: wrong shared nights or rooms'; END IF;
 PERFORM public.admin_reissue_trip_participant_access(rid,encode(extensions.digest(repeat('d',64),'sha256'),'hex'),'Identidad invitado verificada presencialmente QA');
 result:=public.get_trip_participant_receipt(rid,repeat('d',64)); IF jsonb_array_length(result->'reservations')<>1 THEN RAISE EXCEPTION 'TEST: companion leak'; END IF;
 BEGIN PERFORM public.get_trip_participant_receipt(rid,repeat('e',64));RAISE EXCEPTION 'TEST: wrong credential accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM public.admin_reissue_trip_participant_access(rid,encode(extensions.digest(repeat('e',64),'sha256'),'hex'),'Identidad invitado verificada de nuevo QA');
 BEGIN PERFORM public.get_trip_participant_receipt(rid,repeat('d',64));RAISE EXCEPTION 'TEST: old credential accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_history WHERE details::text LIKE '%'||repeat('e',64)||'%') THEN RAISE EXCEPTION 'TEST: raw credential audited'; END IF;
 UPDATE public.trip_assisted_reservations SET recovery_expires_at=now()-interval '1 second' WHERE reservation_id=rid;
 BEGIN PERFORM public.get_trip_participant_receipt(rid,repeat('e',64));RAISE EXCEPTION 'TEST: expired credential accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
INSERT INTO auth.users VALUES('00000000-0000-4000-8000-000000000098',now());
INSERT INTO public.alumnos(id,nombre,apellido,email,user_id,documento,emails_adicionales,telefono) VALUES('00000000-0000-4000-8000-000000000097','Persona','QA','verified@example.invalid','00000000-0000-4000-8000-000000000098','12345678',ARRAY['alias@example.invalid'],'1112345678');
DO $$ DECLARE rid uuid; snapshot jsonb; payments_before text; BEGIN
 SELECT reservation_id INTO rid FROM public.trip_assisted_reservations WHERE booking_id=md5('booking:501')::uuid;
 SELECT terminos_snapshot INTO snapshot FROM public.event_reservations WHERE id=rid;
 SELECT md5(string_agg(to_jsonb(p)::text,'' ORDER BY id)) INTO payments_before FROM public.reservation_payments p;
 BEGIN PERFORM public.admin_link_trip_verified_student(rid,'00000000-0000-4000-8000-000000000097','99999999','Constancia individual verificada QA');RAISE EXCEPTION 'TEST: mismatched document linked';EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'TEST:%' THEN RAISE; END IF;END;
 PERFORM public.admin_link_trip_verified_student(rid,'00000000-0000-4000-8000-000000000097','12345678','Documento y titular cotejados presencialmente QA');
 IF (SELECT alumno_id FROM public.event_reservations WHERE id=rid)<>'00000000-0000-4000-8000-000000000097'::uuid OR (SELECT terminos_snapshot FROM public.event_reservations WHERE id=rid) IS DISTINCT FROM snapshot THEN RAISE EXCEPTION 'TEST: identity/accepted terms damaged'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,'' ORDER BY id)) FROM public.reservation_payments p) IS DISTINCT FROM payments_before THEN RAISE EXCEPTION 'TEST: historical payments changed'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000098',true);
 IF jsonb_array_length(public.get_my_trip_assisted_reservation(rid)->'reservations')<>1 THEN RAISE EXCEPTION 'TEST: recovered student receipt not scoped'; END IF;
END $$;
-- Regression for Programa Formación: its existing service-role handler keeps exact resolution semantics.
SET LOCAL ROLE service_role;
DO $$ DECLARE result jsonb;BEGIN
 result:=public.resolve_alumno_for_enrollment('verified@example.invalid','Otro','Nombre',NULL);IF result->>'alumno_id'<>'00000000-0000-4000-8000-000000000097' THEN RAISE EXCEPTION 'TEST: canonical program enrollment broken';END IF;
 result:=public.resolve_alumno_for_enrollment('alias@example.invalid','Otro','Nombre',NULL);IF result->>'alumno_id'<>'00000000-0000-4000-8000-000000000097' OR result->>'agregar_email_adicional'<>'true' THEN RAISE EXCEPTION 'TEST: alias enrollment broken';END IF;
 result:=public.resolve_alumno_for_enrollment('new@example.invalid','Persona','QA','1112345678');IF result->>'match'<>'telefono_nombre' THEN RAISE EXCEPTION 'TEST: program phone regression';END IF;
 result:=public.resolve_alumno_for_enrollment('other@example.invalid','Otra','Persona','1112345678');IF result->>'match'<>'posible_duplicado' OR result->>'alumno_id' IS NOT NULL THEN RAISE EXCEPTION 'TEST: program duplicate regression';END IF;
 result:=public.resolve_alumno_for_enrollment('new@example.invalid','Nuevo','Cliente',NULL);IF result->>'match'<>'nuevo' THEN RAISE EXCEPTION 'TEST: new enrollment regression';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.resolve_alumno_for_enrollment('verified@example.invalid','Persona','QA',NULL);RAISE EXCEPTION 'TEST: anon resolver exposed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.admin_shared_trip_rooming('408a8eb8-fb62-4a50-ad6d-040bd5716797');RAISE EXCEPTION 'TEST: anon rooming exposed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.resolve_alumno_for_enrollment('verified@example.invalid','Persona','QA',NULL);RAISE EXCEPTION 'TEST: authenticated resolver exposed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.admin_prepare_shared_trip_rooms('408a8eb8-fb62-4a50-ad6d-040bd5716797');RAISE EXCEPTION 'TEST: student prepared rooms';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Shared rooming, individual recovery and program privileges regression OK';