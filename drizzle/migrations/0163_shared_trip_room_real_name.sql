ALTER TABLE public.event_rooms ADD COLUMN IF NOT EXISTS nombre_real text;
COMMENT ON COLUMN public.event_rooms.nombre_real IS 'Nombre o número real de la unidad cuando se conoce; el código interno provisional (nombre) no se modifica.';

CREATE UNIQUE INDEX IF NOT EXISTS event_rooms_pool_nombre_real_uniq
  ON public.event_rooms (trip_pool_id, lower(btrim(nombre_real)))
  WHERE trip_pool_id IS NOT NULL AND nombre_real IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_rename_shared_trip_room(p_room_id uuid, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE h record; v text := nullif(btrim(coalesce(p_name,'')),'');
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.event_rooms WHERE id=p_room_id;
 IF NOT FOUND OR h.trip_pool_id IS NULL THEN RAISE EXCEPTION 'Habitación fuera del inventario compartido'; END IF;
 IF v IS NOT NULL AND length(v)>60 THEN RAISE EXCEPTION 'El nombre real admite hasta 60 caracteres'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=h.trip_pool_id FOR UPDATE;
 IF v IS NOT NULL AND EXISTS(SELECT 1 FROM public.event_rooms WHERE trip_pool_id=h.trip_pool_id AND id<>p_room_id AND lower(btrim(nombre_real))=lower(v)) THEN RAISE EXCEPTION 'Ya existe otra unidad con ese nombre o número'; END IF;
 IF h.nombre_real IS NOT DISTINCT FROM v THEN RETURN; END IF;
 UPDATE public.event_rooms SET nombre_real=v WHERE id=p_room_id;
 INSERT INTO public.audit_log(user_id,user_email,user_role,action,entity_type,entity_id,details)
 VALUES(auth.uid(),auth.email(),'admin','alojamiento_nombre_real','event_room',p_room_id::text,jsonb_build_object('pool_id',h.trip_pool_id,'codigo_interno',h.nombre,'anterior',h.nombre_real,'nuevo',v));
END $function$;
REVOKE ALL ON FUNCTION public.admin_rename_shared_trip_room(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_rename_shared_trip_room(uuid,text) TO authenticated;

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
 'rooms',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',nombre,'real_name',nombre_real,'capacity',capacidad,'group_key',trip_group_key) ORDER BY trip_group_key,sort_order),'[]') FROM public.event_rooms WHERE trip_pool_id=pool),
 'participants',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'event',ev.title,'package',r.package_nombre_snapshot,'group_key',m.group_key,'check_in',e.check_in,'check_out',e.check_out,'room_id',a.room_id,'companions',(SELECT coalesce(jsonb_agg(nombre),'[]') FROM public.reservation_roommates WHERE reservation_id=r.id AND status='accepted'))),'[]') FROM public.event_reservations r
 JOIN public.trip_capacity_events e ON e.event_id=r.event_id AND e.pool_id=pool JOIN public.events ev ON ev.id=e.event_id JOIN public.trip_capacity_packages m ON m.package_id=r.package_id
 JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id JOIN public.trip_assisted_bookings b ON b.id=l.booking_id LEFT JOIN public.event_room_assignments a ON a.reservation_id=r.id
 WHERE r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada') AND (r.confirmed_at IS NOT NULL OR b.expires_at>now())));
END $function$;