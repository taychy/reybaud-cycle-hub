-- San Luis enero 2027 (Full + Mini): inventario confirmado de 21 plazas comerciales.
-- Las unidades provisionales sobrantes se archivan (archived_at), nunca se borran: conservan código e historial.
-- Reversible: subir trip_capacity_groups.room_count / trip_capacity_pools.total_capacity y, con
-- set_config('app.trip_room_archive', <id>, true), poner archived_at = NULL en la unidad a reactivar.
ALTER TABLE public.event_rooms ADD COLUMN IF NOT EXISTS archived_at timestamptz, ADD COLUMN IF NOT EXISTS archived_reason text;
CREATE OR REPLACE FUNCTION public._shared_trip_room_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  OR NEW.package_id IS NOT NULL OR NOT NEW.internal_provisional
  OR NEW.tipo IS DISTINCT FROM (CASE g.places_per_room WHEN 1 THEN 'individual' WHEN 2 THEN 'doble' ELSE 'cabana' END)
  OR NEW.nombre NOT LIKE 'INTERNO · % (provisional)' THEN RAISE EXCEPTION 'Código interno, tipo y capacidad deben coincidir con el inventario autorizado'; END IF;
 -- Capacity equals the confirmed places per unit, except the audited one-extra-place exception within the group's allowance.
 IF NEW.capacidad IS DISTINCT FROM g.places_per_room AND (
   TG_OP<>'UPDATE' OR NEW.capacidad IS DISTINCT FROM g.places_per_room+1 OR g.max_extra_place_units<1
   OR (SELECT count(*) FROM public.event_rooms WHERE trip_pool_id=pool AND trip_group_key=NEW.trip_group_key AND id<>NEW.id AND capacidad<>g.places_per_room)>=g.max_extra_place_units
 ) THEN RAISE EXCEPTION 'Código interno, tipo y capacidad deben coincidir con el inventario autorizado'; END IF;
 IF TG_OP='UPDATE' AND (NEW.event_id,NEW.trip_group_key,NEW.tipo,NEW.nombre,NEW.genero) IS DISTINCT FROM (OLD.event_id,OLD.trip_group_key,OLD.tipo,OLD.nombre,OLD.genero) THEN RAISE EXCEPTION 'No se redefine una unidad física compartida'; END IF;
 IF TG_OP='UPDATE' AND NEW.capacidad IS DISTINCT FROM OLD.capacidad AND (
   auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()))
   OR current_setting('app.trip_room_capacity',true) IS DISTINCT FROM NEW.id::text
 ) THEN RAISE EXCEPTION 'No se redefine una unidad física compartida' USING ERRCODE='42501'; END IF;
 -- Archived units keep code and history, never count as inventory and change only through the audited archive circuit.
 IF TG_OP='INSERT' AND NEW.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Una unidad nueva no nace archivada'; END IF;
 IF TG_OP='UPDATE' AND (NEW.archived_at IS DISTINCT FROM OLD.archived_at OR NEW.archived_reason IS DISTINCT FROM OLD.archived_reason) THEN
  IF current_setting('app.trip_room_archive',true) IS DISTINCT FROM NEW.id::text THEN RAISE EXCEPTION 'El archivo de una unidad es una operación administrativa auditada' USING ERRCODE='42501'; END IF;
  IF NEW.archived_at IS NOT NULL AND (NEW.nombre_real IS NOT NULL OR NEW.capacidad<>g.places_per_room OR EXISTS(SELECT 1 FROM public.event_room_assignments WHERE room_id=NEW.id)) THEN RAISE EXCEPTION 'Solo se archiva una unidad vacía, sin nombre real ni plaza adicional'; END IF;
 ELSIF TG_OP='UPDATE' AND OLD.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Unidad archivada: reactivala antes de modificarla'; END IF;
 IF NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;
 SELECT count(*) INTO room_count_now FROM public.event_rooms WHERE trip_pool_id=pool AND trip_group_key=NEW.trip_group_key AND id<>NEW.id AND archived_at IS NULL;
 IF room_count_now>=g.room_count THEN RAISE EXCEPTION 'No se agregan habitaciones ni plazas al inventario confirmado'; END IF;
 RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public._shared_trip_assignment_check(p_room uuid,p_reservation uuid,p_assignment uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE h record; r record; n date; occupied integer;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()))
  OR current_setting('app.trip_rooming',true) IS DISTINCT FROM p_reservation::text THEN RAISE EXCEPTION 'Asignación solo por administración y circuito auditado' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.event_rooms WHERE id=p_room;
 IF h.trip_pool_id IS NULL THEN RAISE EXCEPTION 'Habitación fuera del inventario compartido'; END IF;
 IF h.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Unidad archivada: no admite asignaciones'; END IF;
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
END $function$;
CREATE OR REPLACE FUNCTION public.admin_shared_trip_rooming(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE pool uuid; first_night date; last_night date;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 SELECT pool_id INTO pool FROM public.trip_capacity_events WHERE event_id=p_event_id;
 IF pool IS NULL THEN RETURN jsonb_build_object('shared',false); END IF;
 SELECT min(check_in),max(check_out) INTO first_night,last_night FROM public.trip_capacity_events WHERE pool_id=pool;
 RETURN jsonb_build_object('shared',true,'pool_id',pool,'nights',(SELECT jsonb_agg(n::date ORDER BY n) FROM generate_series(first_night,last_night-1,interval '1 day') n),
 'groups',(SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]') FROM public.trip_capacity_groups g WHERE pool_id=pool),
 'rooms',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',nombre,'real_name',nombre_real,'capacity',capacidad,'group_key',trip_group_key) ORDER BY trip_group_key,sort_order),'[]') FROM public.event_rooms WHERE trip_pool_id=pool AND archived_at IS NULL),
 'participants',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'event',ev.title,'package',r.package_nombre_snapshot,'group_key',m.group_key,'check_in',e.check_in,'check_out',e.check_out,'room_id',a.room_id,'companions',(SELECT coalesce(jsonb_agg(nombre),'[]') FROM public.reservation_roommates WHERE reservation_id=r.id AND status='accepted'))),'[]') FROM public.event_reservations r
 JOIN public.trip_capacity_events e ON e.event_id=r.event_id AND e.pool_id=pool JOIN public.events ev ON ev.id=e.event_id JOIN public.trip_capacity_packages m ON m.package_id=r.package_id
 JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id JOIN public.trip_assisted_bookings b ON b.id=l.booking_id LEFT JOIN public.event_room_assignments a ON a.reservation_id=r.id
 WHERE r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada') AND (r.confirmed_at IS NOT NULL OR b.expires_at>now())));
END $function$;

DO $adj$
DECLARE p uuid:='07180718-2027-4027-8027-000000000039'; full_ev uuid:='408a8eb8-fb62-4a50-ad6d-040bd5716797'; r record; n integer:=0; u record; snap jsonb;
BEGIN
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=p FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Inventario no encontrado'; END IF;
 IF (SELECT total_capacity FROM public.trip_capacity_pools WHERE id=p)=21 THEN RETURN; END IF;
 SELECT jsonb_build_object('total',(SELECT total_capacity FROM public.trip_capacity_pools WHERE id=p),
  'grupos',(SELECT jsonb_object_agg(group_key,room_count) FROM public.trip_capacity_groups WHERE pool_id=p),
  'cupos',(SELECT jsonb_object_agg(event_id,commercial_cap) FROM public.trip_capacity_events WHERE pool_id=p)) INTO snap;
 IF snap->>'total'<>'39' OR snap->'grupos'<>'{"hotel_individual":10,"hotel_doble":10,"cabana_3_plazas":3}'::jsonb THEN RAISE EXCEPTION 'El inventario cambió desde la verificación: %',snap; END IF;
 SELECT count(*) t, count(*) FILTER(WHERE m.group_key='hotel_individual') i, count(*) FILTER(WHERE m.group_key='hotel_doble') d, count(*) FILTER(WHERE m.group_key='cabana_3_plazas') c INTO u
  FROM public.event_reservations x JOIN public.trip_capacity_packages m ON m.package_id=x.package_id AND m.pool_id=p
  WHERE x.cancelled_at IS NULL AND x.reservation_status NOT IN ('cancelada','rechazada');
 IF u.t>21 OR u.i>2 OR u.d>10 OR u.c>9 OR EXISTS(SELECT 1 FROM public.trip_capacity_holds WHERE pool_id=p AND released_at IS NULL) THEN RAISE EXCEPTION 'Las reservas o retenciones vigentes no entran en el inventario reducido: %',to_jsonb(u); END IF;
 FOR r IN SELECT * FROM public.event_rooms WHERE trip_pool_id=p AND archived_at IS NULL
   AND ((trip_group_key='hotel_individual' AND sort_order>2) OR (trip_group_key='hotel_doble' AND sort_order>5)) ORDER BY trip_group_key,sort_order FOR UPDATE LOOP
  IF r.nombre_real IS NOT NULL OR r.nombre !~ ' · (0[3-9]|10) \(provisional\)$' OR EXISTS(SELECT 1 FROM public.event_room_assignments WHERE room_id=r.id) THEN RAISE EXCEPTION 'La unidad % está asignada, nombrada o fuera del rango a archivar',r.nombre; END IF;
  PERFORM set_config('app.trip_room_archive',r.id::text,true);
  UPDATE public.event_rooms SET archived_at=now(), archived_reason='Inventario confirmado San Luis enero 2027: 21 plazas (2 individuales, 5 dobles, 3 cabañas)' WHERE id=r.id;
  n:=n+1;
 END LOOP;
 PERFORM set_config('app.trip_room_archive','',true);
 IF n<>13 THEN RAISE EXCEPTION 'Se esperaban 13 unidades a archivar y hubo %',n; END IF;
 UPDATE public.trip_capacity_groups SET room_count=2 WHERE pool_id=p AND group_key='hotel_individual';
 UPDATE public.trip_capacity_groups SET room_count=5 WHERE pool_id=p AND group_key='hotel_doble';
 UPDATE public.trip_capacity_pools SET total_capacity=21 WHERE id=p;
 UPDATE public.trip_capacity_events SET commercial_cap=16 WHERE pool_id=p AND event_id=full_ev;
 IF EXISTS(SELECT 1 FROM public.trip_capacity_groups g WHERE g.pool_id=p AND g.room_count<>(SELECT count(*) FROM public.event_rooms e WHERE e.trip_pool_id=p AND e.trip_group_key=g.group_key AND e.archived_at IS NULL))
  OR (SELECT sum(room_count*places_per_room) FROM public.trip_capacity_groups WHERE pool_id=p)<>21 THEN RAISE EXCEPTION 'Unidades activas y plazas no concilian'; END IF;
 INSERT INTO public.audit_log(user_role,action,entity_type,entity_id,details)
 VALUES('system','alojamiento_inventario_ajustado','trip_capacity_pool',p::text,jsonb_build_object('anterior',snap,'nuevo',jsonb_build_object('total',21,'grupos',jsonb_build_object('hotel_individual',2,'hotel_doble',5,'cabana_3_plazas',3),'cupo_full',16),
  'unidades_archivadas',n,'reservas_activas',to_jsonb(u),'motivo','Ajuste operativo autorizado por administración; unidades archivadas sin borrar, asignaciones, pagos y paquetes sin cambios'));
END $adj$;
