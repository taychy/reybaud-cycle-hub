-- San Luis 2027. Only aggregate inventory is returned to the public booking page.
-- The private scope contains no names, prices, contact details or authentication data.
CREATE SCHEMA IF NOT EXISTS private;
CREATE TABLE IF NOT EXISTS private.sl27_cabin_cohort (
 reservation_id uuid PRIMARY KEY REFERENCES public.event_reservations(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS private.sl27_protection (
 request_id uuid PRIMARY KEY REFERENCES public.event_enrollment_requests(id) ON DELETE CASCADE,
 start_night date NOT NULL, released_at timestamptz
);
ALTER TABLE private.sl27_protection ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sl27_cabin_cohort ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.sl27_protection, private.sl27_cabin_cohort FROM PUBLIC,anon,authenticated;
-- Serialize the commercial change with the existing booking/rooming lock.
DO $sl$
BEGIN
 PERFORM 1 FROM public.trip_capacity_pools WHERE id='07180718-2027-4027-8027-000000000039' FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT EXISTS (SELECT FROM private.sl27_cabin_cohort) THEN
  INSERT INTO private.sl27_cabin_cohort
  SELECT DISTINCT r.id FROM public.event_reservations r
   JOIN public.event_room_assignments a ON a.reservation_id=r.id
   JOIN public.event_rooms u ON u.id=a.room_id
   JOIN public.trip_capacity_packages m ON m.package_id=r.package_id AND m.pool_id=u.trip_pool_id
   WHERE u.trip_pool_id='07180718-2027-4027-8027-000000000039' AND u.trip_group_key='cabana_3_plazas'
    AND u.capacidad=4 AND u.archived_at IS NULL AND m.group_key=u.trip_group_key
    AND r.event_id='5380df24-6bbf-4d25-81cd-a1ab2b41bd94'
    AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada');
 END IF;
 -- Existing request only. Keep the personal reference out of the public bundle and the repository.
 INSERT INTO private.sl27_protection(request_id,start_night)
 SELECT r.id,date '2027-01-20' FROM public.event_enrollment_requests r
 JOIN public.trip_capacity_packages m ON m.package_id=r.package_id
 WHERE r.event_id='5380df24-6bbf-4d25-81cd-a1ab2b41bd94'
 AND m.group_key='hotel_doble' AND r.people_count=1 AND r.status IN ('en_revision','aprobada_cotizacion')
 AND encode(sha256(convert_to(r.id::text,'UTF8')),'hex')='bb706320f0e7e5f2acb157184dc9107e96460fd2405f0305e27251e058e20b82'
 ON CONFLICT (request_id) DO NOTHING;
 UPDATE public.trip_capacity_pools SET total_capacity=23
 WHERE id='07180718-2027-4027-8027-000000000039' AND total_capacity=22;
 UPDATE public.events SET max_capacity=16,metadata=jsonb_set(coalesce(metadata,'{}'::jsonb),'{total_spots}','"16"'::jsonb,true)
 WHERE id='408a8eb8-fb62-4a50-ad6d-040bd5716797' AND (max_capacity IS DISTINCT FROM 16 OR metadata->>'total_spots' IS DISTINCT FROM '16');
END $sl$;

-- Same accounting for previews, booking and administration. One row per stay.
CREATE OR REPLACE FUNCTION private.sl27_stays(excluded uuid)
RETURNS TABLE(event_id uuid,group_key text,starts date,ends date,qty int,category text,original_party boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $sql$
 SELECT r.event_id,m.group_key::text,
 least(e.check_in - (EXISTS (SELECT 1 FROM public.reservation_addons a WHERE a.reservation_id=r.id AND a.noche_timing='antes' AND a.cantidad>0))::int,pr.start_night),
 e.check_out,1,'reservation'::text,(co.reservation_id IS NOT NULL AND m.group_key='cabana_3_plazas' AND r.event_id='5380df24-6bbf-4d25-81cd-a1ab2b41bd94')
 FROM public.event_reservations r
 JOIN public.trip_capacity_events e ON e.event_id=r.event_id
 JOIN public.trip_capacity_packages m ON m.package_id=r.package_id AND m.pool_id=e.pool_id
 LEFT JOIN private.sl27_cabin_cohort co ON co.reservation_id=r.id
 LEFT JOIN public.trip_capacity_reservation_links l ON l.reservation_id=r.id
 LEFT JOIN private.sl27_protection pr ON pr.request_id=l.request_id AND pr.released_at IS NULL AND m.group_key='hotel_doble'
 WHERE e.pool_id='07180718-2027-4027-8027-000000000039'
 AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada') AND r.id IS DISTINCT FROM excluded
 UNION ALL
 SELECT r.event_id,h.group_key::text,least(e.check_in,pr.start_night),e.check_out,h.people_count,'hold',false
 FROM public.trip_capacity_holds h JOIN public.event_enrollment_requests r ON r.id=h.request_id
 JOIN public.trip_capacity_events e ON e.event_id=r.event_id AND e.pool_id=h.pool_id
 LEFT JOIN private.sl27_protection pr ON pr.request_id=r.id AND pr.released_at IS NULL AND h.group_key='hotel_doble'
 WHERE h.pool_id='07180718-2027-4027-8027-000000000039' AND h.released_at IS NULL
 AND NOT EXISTS(SELECT FROM public.trip_capacity_reservation_links l WHERE l.request_id=h.request_id)
 UNION ALL
 SELECT r.event_id,m.group_key::text,pr.start_night,e.check_out,1,'protected',false
 FROM private.sl27_protection pr JOIN public.event_enrollment_requests r ON r.id=pr.request_id
 JOIN public.trip_capacity_events e ON e.event_id=r.event_id
 JOIN public.trip_capacity_packages m ON m.package_id=r.package_id AND m.pool_id=e.pool_id
 WHERE pr.released_at IS NULL AND r.id IS DISTINCT FROM excluded AND r.people_count=1
 AND r.event_id='5380df24-6bbf-4d25-81cd-a1ab2b41bd94' AND m.group_key='hotel_doble' AND r.status IN ('en_revision','aprobada_cotizacion')
 AND NOT EXISTS(SELECT FROM public.trip_capacity_holds h WHERE h.request_id=r.id)
 AND NOT EXISTS(SELECT FROM public.trip_capacity_reservation_links l WHERE l.request_id=r.id)
$sql$;
REVOKE ALL ON FUNCTION private.sl27_stays(uuid) FROM PUBLIC,anon,authenticated;

-- Fourth place only while the four original participants remain, never ordinary stock.
CREATE OR REPLACE FUNCTION private.sl27_nights(excluded uuid)
RETURNS TABLE(night date,group_key text,capacity int,reserved_count int,held_count int,protected_count int,remaining int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $sql$
 WITH stays AS MATERIALIZED (SELECT * FROM private.sl27_stays(excluded)),
 grid AS (
 SELECT date '2027-01-18'+d AS night,g.k,g.early,g.late FROM generate_series(0,5) d
 CROSS JOIN (VALUES ('hotel_individual',3,3),('hotel_doble',8,10),('cabana_3_plazas',6,9)) g(k,early,late)
 ), totals AS (
 SELECT n.night, n.k,
 (CASE WHEN n.night < date '2027-01-21' THEN n.early ELSE n.late END)
 + CASE WHEN n.k='cabana_3_plazas' AND n.night>=date '2027-01-21' AND count(*) FILTER(WHERE s.original_party)=4 THEN 1 ELSE 0 END cap,
 coalesce(sum(s.qty) FILTER(WHERE s.category='reservation'),0)::int r,
 coalesce(sum(s.qty) FILTER(WHERE s.category='hold'),0)::int h,
 coalesce(sum(s.qty) FILTER(WHERE s.category='protected'),0)::int p
 FROM grid n LEFT JOIN stays s ON s.group_key=n.k AND n.night>=s.starts AND n.night<s.ends
 GROUP BY n.night,n.k,n.early,n.late
 )
 SELECT night,k,cap,r,h,p,greatest(0,cap-r-h-p) FROM totals
$sql$;
REVOKE ALL ON FUNCTION private.sl27_nights(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.sl27_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $sql$
 WITH summary AS MATERIALIZED (SELECT * FROM private.sl27_nights(NULL)),
 g AS (SELECT group_key,max(capacity) group_capacity,max(reserved_count) reserved_count,
 max(protected_count) protected_count,max(held_count) held_count,min(remaining) remaining
 FROM summary GROUP BY group_key),
 n AS (SELECT night,sum(capacity) capacity,sum(reserved_count) reserved_count,
 sum(protected_count) protected_count,sum(held_count) held_count,sum(remaining) remaining
 FROM summary GROUP BY night)
 SELECT jsonb_build_object('total_capacity',sum(g.group_capacity),'reserved_count',sum(g.reserved_count),
 'protected_count',sum(g.protected_count),'held_count',sum(g.held_count),'remaining',sum(g.remaining),
 'groups',jsonb_agg(to_jsonb(g) ORDER BY g.group_key),'nights',(SELECT jsonb_agg(to_jsonb(n) ORDER BY n.night) FROM n)) FROM g
$sql$;
REVOKE ALL ON FUNCTION private.sl27_summary() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public._trip_request_capacity(p_event_id uuid, p_package_id uuid, p_exclude uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record; g record; n date; used_total integer; used_group integer; used_camp integer; a_camp integer; a_pool integer; a_group integer; available integer; reason text;
BEGIN
 SELECT e.*,p.total_capacity INTO c FROM public.trip_capacity_events e JOIN public.trip_capacity_pools p ON p.id=e.pool_id WHERE e.event_id=p_event_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false); END IF;
 SELECT grp.* INTO g FROM public.trip_capacity_packages m JOIN public.trip_capacity_groups grp USING(pool_id,group_key) JOIN public.event_packages p ON p.id=m.package_id WHERE m.package_id=p_package_id AND p.event_id=p_event_id AND m.pool_id=c.pool_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false); END IF;
 IF c.pool_id='07180718-2027-4027-8027-000000000039' THEN
   SELECT coalesce(sum(s.qty),0) INTO used_camp FROM private.sl27_stays(p_exclude) s WHERE s.event_id=p_event_id;
   a_camp:=c.commercial_cap-used_camp;
   WITH nights AS MATERIALIZED (SELECT * FROM private.sl27_nights(p_exclude) x WHERE x.night>=c.check_in AND x.night<c.check_out),
   by_day AS (SELECT night,least(c.total_capacity,sum(capacity))::int AS cap,
     sum(reserved_count+held_count+protected_count)::int AS taken,
     sum(protected_count)::int AS protected FROM nights GROUP BY night)
   SELECT min(cap-taken),max(cap),max(protected),
   (SELECT min(x.remaining) FROM nights x WHERE x.group_key=g.group_key),
   (SELECT max(x.capacity) FROM nights x WHERE x.group_key=g.group_key)
   INTO a_pool,used_total,used_group,a_group,available FROM by_day;
   IF a_group IS NULL OR a_pool IS NULL THEN RETURN jsonb_build_object('ok',false); END IF;
   reason:=CASE WHEN a_group<=0 THEN 'no quedan plazas de ese tipo de alojamiento en al menos una noche'
                WHEN a_camp<=0 THEN 'cupo comercial de este camp completo'
                WHEN a_pool<=0 THEN 'inventario total del alojamiento completo en al menos una noche' END;
   RETURN jsonb_build_object('ok',true,'remaining',greatest(0,least(a_camp,a_pool,a_group)),
    'total_capacity',used_total,'group_capacity',available,'protected_count',used_group,
    'commercial_cap',c.commercial_cap,'payment_enabled',false,'requires_hotel_validation',true,
    'limit_reason',reason,'group_key',g.group_key);
 END IF;
 SELECT coalesce(sum(o.people),0) INTO used_camp FROM (
 SELECT r.event_id,h.people_count people FROM public.trip_capacity_holds h JOIN public.event_enrollment_requests r ON r.id=h.request_id WHERE h.pool_id=c.pool_id AND h.released_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.trip_capacity_reservation_links l WHERE l.request_id=h.request_id)
 UNION ALL SELECT r.event_id,1 FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id=r.event_id WHERE e.pool_id=c.pool_id AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada') AND r.id IS DISTINCT FROM p_exclude
 ) o WHERE o.event_id=p_event_id;
 a_camp:=c.commercial_cap-used_camp; a_pool:=c.total_capacity; a_group:=g.room_count*g.places_per_room;
 FOR n IN SELECT generate_series(c.check_in,c.check_out-1,interval '1 day')::date LOOP
 SELECT coalesce(sum(o.people),0),coalesce(sum(o.people) FILTER(WHERE o.group_key=g.group_key),0) INTO used_total,used_group FROM (
 SELECT r.event_id,h.group_key,h.people_count people FROM public.trip_capacity_holds h JOIN public.event_enrollment_requests r ON r.id=h.request_id WHERE h.pool_id=c.pool_id AND h.released_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.trip_capacity_reservation_links l WHERE l.request_id=h.request_id)
 UNION ALL SELECT r.event_id,m.group_key,1 FROM public.event_reservations r JOIN public.trip_capacity_packages m ON m.package_id=r.package_id WHERE m.pool_id=c.pool_id AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada') AND r.id IS DISTINCT FROM p_exclude
 ) o JOIN public.trip_capacity_events e ON e.event_id=o.event_id WHERE e.check_in<=n AND e.check_out>n;
 a_pool:=least(a_pool,c.total_capacity-used_total); a_group:=least(a_group,g.room_count*g.places_per_room-used_group);
 END LOOP;
 available:=least(a_camp,a_pool,a_group);
 reason:=CASE WHEN a_group<=0 THEN 'no quedan plazas de ese tipo de alojamiento en al menos una noche'
              WHEN a_camp<=0 THEN format('cupo comercial de este camp completo (%s plazas)',c.commercial_cap)
              WHEN a_pool<=0 THEN 'inventario total del alojamiento completo en al menos una noche' END;
 RETURN jsonb_build_object('ok',true,'remaining',greatest(0,available),'total_capacity',c.total_capacity,'group_capacity',g.room_count*g.places_per_room,'commercial_cap',c.commercial_cap,'payment_enabled',false,'requires_hotel_validation',true,'limit_reason',reason,'group_key',g.group_key);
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
 RETURN (CASE WHEN pool='07180718-2027-4027-8027-000000000039'
   THEN jsonb_build_object('commercial',private.sl27_summary()) ELSE '{}'::jsonb END)
   || jsonb_build_object('shared',true,'pool_id',pool,'nights',(SELECT jsonb_agg(n::date ORDER BY n) FROM generate_series(first_night,last_night-1,interval '1 day') n),
 'groups',(SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]') FROM public.trip_capacity_groups g WHERE pool_id=pool),
 'rooms',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',nombre,'real_name',nombre_real,'capacity',capacidad,'group_key',trip_group_key) ORDER BY trip_group_key,sort_order),'[]') FROM public.event_rooms WHERE trip_pool_id=pool AND archived_at IS NULL),
 'participants',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'event',ev.title,'package',r.package_nombre_snapshot,'group_key',m.group_key,'check_in',e.check_in,'check_out',e.check_out,'room_id',a.room_id,'companions',(SELECT coalesce(jsonb_agg(nombre),'[]') FROM public.reservation_roommates WHERE reservation_id=r.id AND status='accepted'))),'[]') FROM public.event_reservations r
 JOIN public.trip_capacity_events e ON e.event_id=r.event_id AND e.pool_id=pool JOIN public.events ev ON ev.id=e.event_id JOIN public.trip_capacity_packages m ON m.package_id=r.package_id
 JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id JOIN public.trip_assisted_bookings b ON b.id=l.booking_id LEFT JOIN public.event_room_assignments a ON a.reservation_id=r.id
 WHERE r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada') AND (r.confirmed_at IS NOT NULL OR b.expires_at>now())));
END $function$;
CREATE OR REPLACE FUNCTION public.admin_hold_trip_request_capacity(p_request_id uuid, p_release boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.event_enrollment_requests%ROWTYPE; m record; h public.trip_capacity_holds%ROWTYPE; a jsonb; actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR NOT(public.has_role(actor,'admin'::public.app_role) OR public.is_super_admin(actor)) THEN RAISE EXCEPTION 'Solo administración puede retener plazas'; END IF;
 IF length(trim(coalesce(p_note,'')))<3 THEN RAISE EXCEPTION 'Indicá la validación del hotel o el motivo de liberación'; END IF;
 SELECT c.pool_id INTO m FROM public.event_enrollment_requests req JOIN public.trip_capacity_events c ON c.event_id=req.event_id WHERE req.id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud fuera del circuito de inventario'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=m.pool_id FOR UPDATE;
 SELECT * INTO r FROM public.event_enrollment_requests WHERE id=p_request_id FOR UPDATE;
 SELECT * INTO h FROM public.trip_capacity_holds WHERE request_id=p_request_id;
 IF p_release IS TRUE THEN
 IF h.request_id IS NULL AND m.pool_id='07180718-2027-4027-8027-000000000039' THEN
  UPDATE private.sl27_protection SET released_at=now() WHERE request_id=r.id AND released_at IS NULL;
  IF FOUND THEN
   INSERT INTO public.event_enrollment_request_history(request_id,actor_user_id,action,from_status,to_status,review_note,details)
   VALUES(r.id,actor,'inventario_liberado',r.status,r.status,trim(p_note),jsonb_build_object('provisional',true));
   RETURN jsonb_build_object('ok',true,'held',false,'payment_enabled',false);
  END IF;
 END IF;
 IF h.request_id IS NULL OR h.released_at IS NOT NULL THEN RETURN jsonb_build_object('ok',true,'held',false,'duplicate',true); END IF;
 UPDATE public.trip_capacity_holds SET released_at=now(),released_by=actor,release_note=trim(p_note) WHERE request_id=p_request_id;
 ELSE
 IF h.request_id IS NOT NULL AND h.released_at IS NULL THEN RETURN jsonb_build_object('ok',true,'held',true,'duplicate',true,'payment_enabled',false); END IF;
 IF r.status<>'aprobada_cotizacion' OR NOT r.hotel_validated OR r.approved_unit_price IS NULL THEN RAISE EXCEPTION 'Primero aprobá la cotización y validá con el hotel a todas las personas'; END IF;
 SELECT * INTO m FROM public.trip_capacity_packages WHERE package_id=r.package_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Paquete sin inventario compartido'; END IF;
 a:=CASE WHEN m.pool_id='07180718-2027-4027-8027-000000000039'
 THEN public._trip_request_capacity(r.event_id,r.package_id,r.id)
 ELSE public.get_trip_request_capacity(r.event_id,r.package_id) END;
 IF coalesce((a->>'remaining')::integer,0)<r.people_count THEN RAISE EXCEPTION 'No hay plazas suficientes en el inventario compartido'; END IF;
 INSERT INTO public.trip_capacity_holds(request_id,pool_id,group_key,people_count,approved_unit_price,held_by,hold_note) VALUES(r.id,m.pool_id,m.group_key,r.people_count,r.approved_unit_price,actor,trim(p_note)) ON CONFLICT(request_id) DO UPDATE SET released_at=NULL,released_by=NULL,release_note=NULL,held_at=now(),held_by=actor,hold_note=trim(p_note),approved_unit_price=excluded.approved_unit_price,pool_id=excluded.pool_id,group_key=excluded.group_key,people_count=excluded.people_count;
 END IF;
 INSERT INTO public.event_enrollment_request_history(request_id,actor_user_id,action,from_status,to_status,review_note,details) VALUES(r.id,actor,CASE WHEN p_release IS TRUE THEN 'inventario_liberado' ELSE 'inventario_retenido' END,r.status,r.status,trim(p_note),jsonb_build_object('people_count',r.people_count,'payment_enabled',false));
 RETURN jsonb_build_object('ok',true,'held',p_release IS DISTINCT FROM true,'payment_enabled',false);
END $function$;
