-- Idempotent additive migration (applied with authorization).
-- Additive rooming on existing tables; no hotel rows, bookings, payments or customer backfill.
ALTER TABLE public.event_rooms ADD COLUMN IF NOT EXISTS trip_pool_id uuid REFERENCES public.trip_capacity_pools(id),
 ADD COLUMN IF NOT EXISTS trip_group_key text, ADD COLUMN IF NOT EXISTS internal_provisional boolean NOT NULL DEFAULT false;
DO $c$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='room_trip_group_fk') THEN ALTER TABLE public.event_rooms ADD CONSTRAINT room_trip_group_fk FOREIGN KEY(trip_pool_id,trip_group_key) REFERENCES public.trip_capacity_groups(pool_id,group_key); END IF; END $c$;
CREATE INDEX IF NOT EXISTS room_trip_pool_idx ON public.event_rooms(trip_pool_id);
ALTER TABLE public.trip_assisted_reservations ADD COLUMN IF NOT EXISTS recovery_hash text, ADD COLUMN IF NOT EXISTS recovery_expires_at timestamptz;

CREATE OR REPLACE FUNCTION public._shared_trip_room_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pool uuid; g record; room_count_now integer;
BEGIN
 pool:=CASE WHEN TG_OP='DELETE' THEN OLD.trip_pool_id ELSE NEW.trip_pool_id END;
 IF TG_OP='UPDATE' AND OLD.trip_pool_id IS DISTINCT FROM NEW.trip_pool_id THEN RAISE EXCEPTION 'No se cambia el inventario de una habitación'; END IF;
 IF pool IS NULL THEN
  IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM public.trip_capacity_events WHERE event_id=NEW.event_id) THEN RAISE EXCEPTION 'Este camp usa únicamente habitaciones del inventario compartido'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
 END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=pool FOR UPDATE;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Conservá los códigos internos y su historial'; END IF;
 SELECT * INTO g FROM public.trip_capacity_groups WHERE pool_id=pool AND group_key=NEW.trip_group_key;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.trip_capacity_events WHERE event_id=NEW.event_id AND pool_id=pool)
  OR NEW.package_id IS NOT NULL OR NEW.capacidad IS DISTINCT FROM g.places_per_room OR NOT NEW.internal_provisional
  OR NEW.tipo IS DISTINCT FROM (CASE g.places_per_room WHEN 1 THEN 'individual' WHEN 2 THEN 'doble' ELSE 'cabana' END)
  OR NEW.nombre NOT LIKE 'INTERNO · % (provisional)' THEN RAISE EXCEPTION 'Código interno, tipo y capacidad deben coincidir con el inventario autorizado'; END IF;
 IF TG_OP='UPDATE' AND (NEW.event_id,NEW.trip_group_key,NEW.capacidad,NEW.tipo,NEW.nombre,NEW.genero) IS DISTINCT FROM (OLD.event_id,OLD.trip_group_key,OLD.capacidad,OLD.tipo,OLD.nombre,OLD.genero) THEN RAISE EXCEPTION 'No se redefine una unidad física compartida'; END IF;
 SELECT count(*) INTO room_count_now FROM public.event_rooms WHERE trip_pool_id=pool AND trip_group_key=NEW.trip_group_key AND id<>NEW.id;
 IF room_count_now>=g.room_count THEN RAISE EXCEPTION 'No se agregan habitaciones ni plazas al inventario confirmado'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._shared_trip_room_guard() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS shared_trip_room_guard ON public.event_rooms;
CREATE TRIGGER shared_trip_room_guard BEFORE INSERT OR UPDATE OR DELETE ON public.event_rooms FOR EACH ROW EXECUTE FUNCTION public._shared_trip_room_guard();

CREATE OR REPLACE FUNCTION public._shared_trip_assignment_check(p_room uuid,p_reservation uuid,p_assignment uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h record; r record; n date; occupied integer;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()))
  OR current_setting('app.trip_rooming',true) IS DISTINCT FROM p_reservation::text THEN RAISE EXCEPTION 'Asignación solo por administración y circuito auditado' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.event_rooms WHERE id=p_room;
 IF h.trip_pool_id IS NULL THEN RAISE EXCEPTION 'Habitación fuera del inventario compartido'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=h.trip_pool_id FOR UPDATE;
 SELECT er.*,e.check_in,e.check_out,m.group_key,b.expires_at INTO r FROM public.event_reservations er
 JOIN public.trip_capacity_events e ON e.event_id=er.event_id AND e.pool_id=h.trip_pool_id
 JOIN public.trip_capacity_packages m ON m.package_id=er.package_id AND m.pool_id=e.pool_id
 JOIN public.trip_assisted_reservations l ON l.reservation_id=er.id JOIN public.trip_assisted_bookings b ON b.id=l.booking_id WHERE er.id=p_reservation FOR UPDATE OF er;
 IF NOT FOUND OR r.created_by<>'public_assisted' OR r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','rechazada')
  OR (r.confirmed_at IS NULL AND r.expires_at<=now()) OR r.group_key IS DISTINCT FROM h.trip_group_key THEN RAISE EXCEPTION 'Reserva, vigencia o modalidad incompatible con esta habitación'; END IF;
 FOR n IN SELECT generate_series(r.check_in,r.check_out-1,interval '1 day')::date LOOP
  SELECT count(*) INTO occupied FROM public.event_room_assignments a JOIN public.event_reservations x ON x.id=a.reservation_id
  JOIN public.trip_capacity_events e ON e.event_id=x.event_id JOIN public.trip_assisted_reservations l ON l.reservation_id=x.id JOIN public.trip_assisted_bookings b ON b.id=l.booking_id
   WHERE a.room_id=p_room AND a.id IS DISTINCT FROM p_assignment AND x.cancelled_at IS NULL AND x.reservation_status NOT IN ('cancelada','rechazada')
   AND (x.confirmed_at IS NOT NULL OR b.expires_at>now()) AND e.check_in<=n AND e.check_out>n;
  IF occupied>=h.capacidad THEN RAISE EXCEPTION 'La habitación no tiene capacidad para la noche %',n; END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._shared_trip_assignment_check(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
DO $patch$ DECLARE d text; n text; BEGIN
 d:=pg_get_functiondef('public.enforce_event_room_package_consistency()'::regprocedure);
 IF d LIKE '%_shared_trip_assignment_check%' THEN RETURN; END IF;
 n:=replace(d,'BEGIN',E'BEGIN\n IF EXISTS(SELECT 1 FROM public.event_rooms WHERE id=NEW.room_id AND trip_pool_id IS NOT NULL) THEN\n PERFORM public._shared_trip_assignment_check(NEW.room_id,NEW.reservation_id,NEW.id); RETURN NEW; END IF;\n IF EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id=r.event_id WHERE r.id=NEW.reservation_id) THEN RAISE EXCEPTION ''Usá el alojamiento compartido, sin modificar el paquete comercial''; END IF;');
 IF n=d THEN RAISE EXCEPTION 'Definición de rooming inesperada; detener'; END IF; EXECUTE n;
END $patch$;

CREATE OR REPLACE FUNCTION public.admin_prepare_shared_trip_rooms(p_event_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pool uuid; host uuid; g record; i integer;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 SELECT pool_id INTO pool FROM public.trip_capacity_events WHERE event_id=p_event_id; IF pool IS NULL THEN RAISE EXCEPTION 'Sin inventario compartido'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=pool FOR UPDATE;
 SELECT event_id INTO host FROM public.trip_capacity_events WHERE pool_id=pool ORDER BY check_in,event_id LIMIT 1;
 IF EXISTS(SELECT 1 FROM public.event_rooms WHERE event_id IN(SELECT event_id FROM public.trip_capacity_events WHERE pool_id=pool) AND trip_pool_id IS NULL) THEN RAISE EXCEPTION 'Habitaciones anteriores requieren revisión; no duplicar'; END IF;
 FOR g IN SELECT * FROM public.trip_capacity_groups WHERE pool_id=pool LOOP
  FOR i IN 1..g.room_count LOOP
   IF NOT EXISTS(SELECT 1 FROM public.event_rooms WHERE trip_pool_id=pool AND trip_group_key=g.group_key AND sort_order=i) THEN
    INSERT INTO public.event_rooms(event_id,nombre,capacidad,tipo,sort_order,trip_pool_id,trip_group_key,internal_provisional,notas)
    VALUES(host,'INTERNO · '||g.group_key||' · '||lpad(i::text,2,'0')||' (provisional)',g.places_per_room,CASE g.places_per_room WHEN 1 THEN 'individual' WHEN 2 THEN 'doble' ELSE 'cabana' END,i,pool,g.group_key,true,'Código de planificación interna; no corresponde a número del hotel.');
   END IF;
  END LOOP;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.admin_prepare_shared_trip_rooms(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_prepare_shared_trip_rooms(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_assign_shared_trip_room(p_reservation_id uuid,p_room_id uuid,p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid; pool uuid; previous uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(p_note,'')))<5 THEN RAISE EXCEPTION 'Registrá el motivo y la comprobación manual de compañeros'; END IF;
 SELECT l.booking_id,e.pool_id INTO b,pool FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id JOIN public.trip_capacity_events e ON e.event_id=r.event_id WHERE r.id=p_reservation_id;
 IF b IS NULL THEN RAISE EXCEPTION 'Reserva fuera del circuito asistido'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=pool FOR UPDATE;
 SELECT room_id INTO previous FROM public.event_room_assignments WHERE reservation_id=p_reservation_id;
 PERFORM set_config('app.trip_rooming',p_reservation_id::text,true);
 IF p_room_id IS NULL THEN DELETE FROM public.event_room_assignments WHERE reservation_id=p_reservation_id;
 ELSE
  PERFORM public._shared_trip_assignment_check(p_room_id,p_reservation_id,(SELECT id FROM public.event_room_assignments WHERE reservation_id=p_reservation_id));
  INSERT INTO public.event_room_assignments(room_id,reservation_id) VALUES(p_room_id,p_reservation_id) ON CONFLICT(reservation_id) DO UPDATE SET room_id=excluded.room_id;
 END IF;
 PERFORM set_config('app.trip_rooming','',true);
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b,auth.uid(),'alojamiento_manual',jsonb_build_object('reservation_id',p_reservation_id,'previous_room',previous,'room',p_room_id,'note',btrim(p_note)));
END $$;
REVOKE ALL ON FUNCTION public.admin_assign_shared_trip_room(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_shared_trip_room(uuid,uuid,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public._shared_trip_cancel_room() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid;
BEGIN
 IF NEW.cancelled_at IS NOT NULL OR NEW.reservation_status IN ('cancelada','rechazada') THEN
  SELECT l.booking_id INTO b FROM public.trip_assisted_reservations l WHERE l.reservation_id=NEW.id;
  IF b IS NOT NULL THEN
   DELETE FROM public.event_room_assignments a USING public.event_rooms h WHERE a.reservation_id=NEW.id AND a.room_id=h.id AND h.trip_pool_id IS NOT NULL;
   IF FOUND THEN INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b,auth.uid(),'alojamiento_liberado_cancelacion',jsonb_build_object('reservation_id',NEW.id)); END IF;
  END IF;
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._shared_trip_cancel_room() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS shared_trip_cancel_room ON public.event_reservations;
CREATE TRIGGER shared_trip_cancel_room AFTER UPDATE OF cancelled_at,reservation_status ON public.event_reservations FOR EACH ROW EXECUTE FUNCTION public._shared_trip_cancel_room();

CREATE OR REPLACE FUNCTION public.admin_shared_trip_rooming(p_event_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE pool uuid; first_night date; last_night date;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 SELECT pool_id INTO pool FROM public.trip_capacity_events WHERE event_id=p_event_id;
 IF pool IS NULL THEN RETURN jsonb_build_object('shared',false); END IF;
 SELECT min(check_in),max(check_out) INTO first_night,last_night FROM public.trip_capacity_events WHERE pool_id=pool;
 RETURN jsonb_build_object('shared',true,'pool_id',pool,'nights',(SELECT jsonb_agg(n::date ORDER BY n) FROM generate_series(first_night,last_night-1,interval '1 day') n),
 'groups',(SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]') FROM public.trip_capacity_groups g WHERE pool_id=pool),
 'rooms',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',nombre,'capacity',capacidad,'group_key',trip_group_key) ORDER BY trip_group_key,sort_order),'[]') FROM public.event_rooms WHERE trip_pool_id=pool),
 'participants',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'event',ev.title,'package',r.package_nombre_snapshot,'group_key',m.group_key,'check_in',e.check_in,'check_out',e.check_out,'room_id',a.room_id,'companions',(SELECT coalesce(jsonb_agg(nombre),'[]') FROM public.reservation_roommates WHERE reservation_id=r.id AND status='accepted'))),'[]') FROM public.event_reservations r
 JOIN public.trip_capacity_events e ON e.event_id=r.event_id AND e.pool_id=pool JOIN public.events ev ON ev.id=e.event_id JOIN public.trip_capacity_packages m ON m.package_id=r.package_id
 JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id JOIN public.trip_assisted_bookings b ON b.id=l.booking_id LEFT JOIN public.event_room_assignments a ON a.reservation_id=r.id
 WHERE r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada') AND (r.confirmed_at IS NOT NULL OR b.expires_at>now())));
END $$;
REVOKE ALL ON FUNCTION public.admin_shared_trip_rooming(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_shared_trip_rooming(uuid) TO authenticated,service_role;

-- Individual recovery after human verification; raw credentials never stored or audited.
CREATE OR REPLACE FUNCTION public.admin_reissue_trip_participant_access(p_reservation_id uuid,p_hash text,p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 IF coalesce(p_hash,'') !~ '^[a-f0-9]{64}$' OR length(btrim(coalesce(p_note,'')))<10 THEN RAISE EXCEPTION 'Primero verificá la identidad individual y registrá la constancia'; END IF;
 SELECT booking_id INTO b FROM public.trip_assisted_reservations WHERE reservation_id=p_reservation_id FOR UPDATE;
 IF b IS NULL THEN RAISE EXCEPTION 'Reserva asistida no encontrada'; END IF;
 UPDATE public.trip_assisted_reservations SET recovery_hash=p_hash,recovery_expires_at=now()+interval '7 days' WHERE reservation_id=p_reservation_id;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b,auth.uid(),'acceso_individual_reemitido',jsonb_build_object('reservation_id',p_reservation_id,'note',btrim(p_note),'expires_at',now()+interval '7 days'));
END $$;
REVOKE ALL ON FUNCTION public.admin_reissue_trip_participant_access(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reissue_trip_participant_access(uuid,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_trip_participant_receipt(p_reservation_id uuid,p_secret text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid; result jsonb;
BEGIN
 IF coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Acceso inválido o vencido' USING ERRCODE='42501'; END IF;
 SELECT booking_id INTO b FROM public.trip_assisted_reservations WHERE reservation_id=p_reservation_id AND recovery_expires_at>now() AND recovery_hash=encode(extensions.digest(p_secret,'sha256'),'hex');
 IF b IS NULL THEN RAISE EXCEPTION 'Acceso inválido o vencido' USING ERRCODE='42501'; END IF;
 result:=public._trip_assisted_receipt(b);
 RETURN jsonb_set(result,'{reservations}',(SELECT jsonb_agg(x) FROM jsonb_array_elements(result->'reservations') x WHERE x->>'id'=p_reservation_id::text));
END $$;
REVOKE ALL ON FUNCTION public.get_trip_participant_receipt(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trip_participant_receipt(uuid,text) TO anon,authenticated,service_role;

-- Link only an individually verified participant to an existing verified canonical student.
-- The external identity and accepted contract remain as historical evidence; no new customer.
CREATE OR REPLACE FUNCTION public._trip_assisted_identity_link_allowed(n public.event_reservations,o public.event_reservations) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()))
 AND current_setting('app.trip_identity_link',true)=n.id::text AND o.alumno_id IS NULL AND n.alumno_id IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.alumnos a JOIN auth.users u ON u.id=a.user_id WHERE a.id=n.alumno_id AND u.email_confirmed_at IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public._trip_assisted_identity_link_allowed(public.event_reservations,public.event_reservations) FROM PUBLIC,anon,authenticated;
DO $patch$ DECLARE d text; n text; BEGIN
 d:=pg_get_functiondef('public._trip_assisted_reservation_row(public.event_reservations,public.event_reservations,text)'::regprocedure);
 IF d LIKE '%_trip_assisted_identity_link_allowed%' THEN RETURN; END IF;
 n:=replace(d,'IF (n.created_by,n.event_id,n.package_id,n.alumno_id,','IF (n.created_by,n.event_id,n.package_id,CASE WHEN public._trip_assisted_identity_link_allowed(n,o) THEN o.alumno_id ELSE n.alumno_id END,');
 IF n=d THEN RAISE EXCEPTION 'Definición de identidad inesperada; detener'; END IF; EXECUTE n;
END $patch$;
CREATE OR REPLACE FUNCTION public.admin_link_trip_verified_student(p_reservation_id uuid,p_alumno_id uuid,p_document text,p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid; pool uuid; a record; r record;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(p_note,'')))<10 OR length(regexp_replace(coalesce(p_document,''),'[^0-9]','','g'))<7 THEN RAISE EXCEPTION 'Verificá documento y autorización individual; registrá la constancia'; END IF;
 SELECT l.booking_id,e.pool_id INTO b,pool FROM public.trip_assisted_reservations l JOIN public.event_reservations er ON er.id=l.reservation_id JOIN public.trip_capacity_events e ON e.event_id=er.event_id WHERE er.id=p_reservation_id;
 IF b IS NULL THEN RAISE EXCEPTION 'Reserva fuera del circuito asistido'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=pool FOR UPDATE;
 SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 SELECT al.* INTO a FROM public.alumnos al JOIN auth.users u ON u.id=al.user_id AND u.email_confirmed_at IS NOT NULL WHERE al.id=p_alumno_id;
 IF NOT FOUND OR nullif(regexp_replace(coalesce(a.documento,''),'[^0-9]','','g'),'') IS DISTINCT FROM regexp_replace(p_document,'[^0-9]','','g') THEN RAISE EXCEPTION 'Ficha o documento verificado no coinciden'; END IF;
 IF r.alumno_id=p_alumno_id THEN RETURN; END IF;
 IF r.alumno_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.event_reservations WHERE event_id=r.event_id AND alumno_id=p_alumno_id AND id<>r.id AND cancelled_at IS NULL AND reservation_status NOT IN ('cancelada','rechazada')) THEN RAISE EXCEPTION 'Ya hay una identidad o reserva vinculada; revisión individual requerida'; END IF;
 PERFORM set_config('app.trip_identity_link',r.id::text,true);
 UPDATE public.event_reservations SET alumno_id=p_alumno_id WHERE id=r.id;
 PERFORM set_config('app.trip_identity_link','',true);
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b,auth.uid(),'identidad_individual_vinculada',jsonb_build_object('reservation_id',r.id,'alumno_id',p_alumno_id,'note',btrim(p_note)));
END $$;
REVOKE ALL ON FUNCTION public.admin_link_trip_verified_student(uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_link_trip_verified_student(uuid,uuid,text,text) TO authenticated,service_role;

-- Provisional hotel codes remain admin-only; October's existing owner reads unchanged.
ALTER POLICY "Alumnos view rooms via own reservation assignment" ON public.event_rooms USING(trip_pool_id IS NULL AND EXISTS(SELECT 1 FROM public.event_room_assignments era JOIN public.event_reservations er ON er.id=era.reservation_id JOIN public.alumnos a ON a.id=er.alumno_id WHERE era.room_id=event_rooms.id AND a.email=auth.email()));

-- Existing server handler uses its privileged client; browsers cannot call identity lookup.
REVOKE ALL ON FUNCTION public.resolve_alumno_for_enrollment(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_alumno_for_enrollment(text,text,text,text) TO service_role;