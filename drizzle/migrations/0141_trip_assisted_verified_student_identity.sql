-- Only future assisted reservations; no backfill or historical writes.
CREATE OR REPLACE FUNCTION public._trip_assisted_verified_holder(p_email text, p_index integer)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT a.id FROM public.alumnos a
 WHERE auth.uid() IS NOT NULL AND p_index=0 AND a.id=public.current_alumno_id()
 AND lower(btrim(a.email))=lower(btrim(p_email))
$$;
REVOKE ALL ON FUNCTION public._trip_assisted_verified_holder(text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._trip_assisted_verified_holder(text,integer) TO service_role;

DO $patch$ DECLARE d text; n text; BEGIN
 d:=pg_get_functiondef('public.submit_trip_assisted_booking(uuid,text,uuid,uuid,jsonb,text,text,text,boolean,boolean,text)'::regprocedure);
 n:=replace(d,'pid uuid;i integer:=0;','pid uuid;holder uuid;i integer:=0;');
 n:=replace(n,'pid:=gen_random_uuid();rid:=gen_random_uuid();',E'holder:=public._trip_assisted_verified_holder(a->>''email'',i);\n  pid:=CASE WHEN holder IS NULL THEN gen_random_uuid() ELSE NULL END;rid:=gen_random_uuid();');
 n:=replace(n,'INSERT INTO public.event_external_participants(id,nombre,apellido,email,telefono,notas) VALUES(pid,trim(a->>''firstName''),trim(a->>''lastName''),lower(trim(a->>''email'')),p_phone,''Identidad declarada en venta asistida; validación administrativa pendiente'');','IF holder IS NULL THEN INSERT INTO public.event_external_participants(id,nombre,apellido,email,telefono,notas) VALUES(pid,trim(a->>''firstName''),trim(a->>''lastName''),lower(trim(a->>''email'')),p_phone,''Identidad declarada en venta asistida; validación administrativa pendiente''); END IF;');
 n:=replace(n,'INSERT INTO public.event_reservations(id,event_id,external_participant_id,','INSERT INTO public.event_reservations(id,event_id,alumno_id,external_participant_id,');
 n:=replace(n,'VALUES(rid,p_event_id,pid,','VALUES(rid,p_event_id,holder,pid,');
 n:=replace(n,'''identity_verified'',false,','''identity_verified'',holder IS NOT NULL,');
 IF n=d OR strpos(n,'holder uuid;')=0 OR strpos(n,'IF holder IS NULL THEN INSERT')=0 OR strpos(n,'VALUES(rid,p_event_id,holder,pid,')=0 OR strpos(n,'''identity_verified'',holder IS NOT NULL')=0 THEN RAISE EXCEPTION 'Unexpected assisted booking definition; no changes applied'; END IF;
 EXECUTE n;
 d:=pg_get_functiondef('public._trip_assisted_reservation_row(public.event_reservations,public.event_reservations,text)'::regprocedure);
 n:=replace(d,'OR n.alumno_id IS NOT NULL OR n.amount_paid<>0', 'OR n.alumno_id IS DISTINCT FROM public._trip_assisted_verified_holder(n.external_email,(SELECT attendee_index FROM public.trip_assisted_reservations WHERE reservation_id=n.id)) OR (n.alumno_id IS NOT NULL AND n.external_participant_id IS NOT NULL) OR n.amount_paid<>0');
 IF n=d THEN RAISE EXCEPTION 'Unexpected assisted identity guard'; END IF;
 EXECUTE n;
 -- Set native payment ownership at creation, never rewrite a historical payment.
 d:=pg_get_functiondef('public.admin_register_trip_assisted_payment(uuid,uuid,numeric,text,text,date,text)'::regprocedure);
 n:=replace(d,'INSERT INTO public.reservation_payments(id,reservation_id,amount,','INSERT INTO public.reservation_payments(id,reservation_id,alumno_id,amount,');
 n:=replace(n,'VALUES(pid,rec.id,part,','VALUES(pid,rec.id,rec.alumno_id,part,');
 IF n=d OR strpos(n,'VALUES(pid,rec.id,rec.alumno_id,part,')=0 THEN RAISE EXCEPTION 'Unexpected assisted payment definition'; END IF;
 EXECUTE n;
 d:=pg_get_functiondef('public._trip_native_payment_closed()'::regprocedure);
 n:=replace(d,'OR NEW.amount IS DISTINCT FROM a.amount','OR NEW.alumno_id IS DISTINCT FROM (SELECT alumno_id FROM public.event_reservations WHERE id=NEW.reservation_id) OR NEW.amount IS DISTINCT FROM a.amount');
 IF n=d THEN RAISE EXCEPTION 'Unexpected assisted payment guard'; END IF;
 EXECUTE n;
 -- Alias sessions only gain access to their own assisted rows; other events unchanged.
 d:=pg_get_functiondef('public.get_my_reservation(uuid,text)'::regprocedure);
 n:=replace(d,'IF NOT (is_admin OR is_owner OR is_external) THEN', 'IF NOT (is_admin OR is_owner OR is_external OR (auth.uid() IS NOT NULL AND r.created_by=''public_assisted'' AND r.alumno_id=public.current_alumno_id() AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=r.id))) THEN');
 IF n=d THEN RAISE EXCEPTION 'Unexpected reservation ownership definition'; END IF;
 EXECUTE n;
END $patch$;
REVOKE ALL ON FUNCTION public._trip_native_payment_closed() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._trip_native_payment_closed() TO service_role;

CREATE OR REPLACE FUNCTION public.get_my_trip_assisted_reservation(p_reservation_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE r.id=p_reservation_id AND r.alumno_id=public.current_alumno_id() AND r.created_by='public_assisted') THEN
 RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 SELECT booking_id INTO b FROM public.trip_assisted_reservations WHERE reservation_id=p_reservation_id;
 result:=public._trip_assisted_receipt(b);
 -- No companion identities, installments or balances are disclosed via a student's session.
 RETURN jsonb_set(result,'{reservations}',(SELECT jsonb_agg(x) FROM jsonb_array_elements(result->'reservations') x WHERE x->>'id'=p_reservation_id::text));
END $$;
REVOKE ALL ON FUNCTION public.get_my_trip_assisted_reservation(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_trip_assisted_reservation(uuid) TO authenticated,service_role;

-- Extend only reads of assisted rows for canonical/alias sessions. Never widen writes.
CREATE POLICY assisted_owner_installments_read ON public.reservation_installments FOR SELECT TO authenticated
USING(EXISTS(SELECT 1 FROM public.event_reservations r WHERE r.id=reservation_id AND r.created_by='public_assisted' AND r.alumno_id=public.current_alumno_id()));
CREATE POLICY assisted_owner_payments_read ON public.reservation_payments FOR SELECT TO authenticated
USING(EXISTS(SELECT 1 FROM public.event_reservations r WHERE r.id=reservation_id AND r.created_by='public_assisted' AND r.alumno_id=public.current_alumno_id()));
