ALTER TABLE public.trip_capacity_groups ADD COLUMN IF NOT EXISTS max_extra_place_units integer NOT NULL DEFAULT 0;
ALTER TABLE public.trip_capacity_groups ADD CONSTRAINT trip_capacity_groups_extra_place_chk CHECK (max_extra_place_units >= 0 AND max_extra_place_units <= room_count);
COMMENT ON COLUMN public.trip_capacity_groups.max_extra_place_units IS 'Units of this group that may hold one extra physical place by audited admin exception. Never changes commercial places (room_count*places_per_room).';
UPDATE public.trip_capacity_groups SET max_extra_place_units = 1 WHERE pool_id = '07180718-2027-4027-8027-000000000039' AND group_key = 'cabana_3_plazas';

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
 SELECT count(*) INTO room_count_now FROM public.event_rooms WHERE trip_pool_id=pool AND trip_group_key=NEW.trip_group_key AND id<>NEW.id;
 IF room_count_now>=g.room_count THEN RAISE EXCEPTION 'No se agregan habitaciones ni plazas al inventario confirmado'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_set_shared_trip_room_extra_place(p_room_id uuid, p_enable boolean, p_reason text, p_hotel_authorized boolean DEFAULT false, p_participants_agree boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE h record; g record; pool uuid; v text := btrim(coalesce(p_reason,'')); n date; occupied integer; target integer; first_night date; last_night date;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 IF p_enable IS NULL THEN RAISE EXCEPTION 'Indicá si se habilita o se revierte la plaza adicional'; END IF;
 SELECT trip_pool_id INTO pool FROM public.event_rooms WHERE id=p_room_id;
 IF pool IS NULL THEN RAISE EXCEPTION 'Habitación fuera del inventario compartido'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=pool FOR UPDATE;
 SELECT * INTO h FROM public.event_rooms WHERE id=p_room_id FOR UPDATE;
 SELECT * INTO g FROM public.trip_capacity_groups WHERE pool_id=pool AND group_key=h.trip_group_key;
 IF NOT FOUND THEN RAISE EXCEPTION 'Habitación fuera del inventario compartido'; END IF;
 IF length(v)<10 OR length(v)>500 THEN RAISE EXCEPTION 'Registrá el motivo (entre 10 y 500 caracteres)'; END IF;
 IF p_enable THEN
  IF NOT coalesce(p_hotel_authorized,false) OR NOT coalesce(p_participants_agree,false) THEN RAISE EXCEPTION 'Confirmá que el hotel autoriza la plaza adicional y que los participantes acuerdan compartir'; END IF;
  IF g.max_extra_place_units<1 THEN RAISE EXCEPTION 'Este tipo de unidad no admite una plaza adicional'; END IF;
  IF h.capacidad<>g.places_per_room THEN RAISE EXCEPTION 'Esta unidad ya tiene la plaza adicional habilitada'; END IF;
  IF (SELECT count(*) FROM public.event_rooms WHERE trip_pool_id=pool AND trip_group_key=h.trip_group_key AND id<>p_room_id AND capacidad<>g.places_per_room)>=g.max_extra_place_units THEN
   RAISE EXCEPTION 'Ya hay una unidad con plaza adicional en este inventario; revertila antes de habilitar otra'; END IF;
  target:=g.places_per_room+1;
 ELSE
  IF h.capacidad=g.places_per_room THEN RAISE EXCEPTION 'Esta unidad no tiene una plaza adicional habilitada'; END IF;
  target:=g.places_per_room;
  SELECT min(check_in),max(check_out) INTO first_night,last_night FROM public.trip_capacity_events WHERE pool_id=pool;
  FOR n IN SELECT generate_series(first_night,last_night-1,interval '1 day')::date LOOP
   SELECT count(*) INTO occupied FROM public.event_room_assignments a JOIN public.event_reservations x ON x.id=a.reservation_id
   JOIN public.trip_capacity_events e ON e.event_id=x.event_id JOIN public.trip_assisted_reservations l ON l.reservation_id=x.id JOIN public.trip_assisted_bookings b ON b.id=l.booking_id
    WHERE a.room_id=p_room_id AND x.cancelled_at IS NULL AND x.reservation_status NOT IN ('cancelada','rechazada')
    AND (x.confirmed_at IS NOT NULL OR b.expires_at>now()) AND e.check_in<=n AND e.check_out>n;
   IF occupied>target THEN RAISE EXCEPTION 'No se puede volver a % plazas: la noche % tiene % ocupantes. Trasladá o quitá a una persona primero', target, n, occupied; END IF;
  END LOOP;
 END IF;
 PERFORM set_config('app.trip_room_capacity',p_room_id::text,true);
 UPDATE public.event_rooms SET capacidad=target WHERE id=p_room_id;
 PERFORM set_config('app.trip_room_capacity','',true);
 INSERT INTO public.audit_log(user_id,user_email,user_role,action,entity_type,entity_id,details)
 VALUES(auth.uid(),auth.email(),'admin',CASE WHEN p_enable THEN 'alojamiento_plaza_adicional_habilitada' ELSE 'alojamiento_plaza_adicional_revertida' END,'event_room',p_room_id::text,
  jsonb_build_object('pool_id',pool,'codigo_interno',h.nombre,'nombre_real',h.nombre_real,'capacidad_anterior',h.capacidad,'capacidad_nueva',target,'motivo',v,
   'declarado_por_administracion',CASE WHEN p_enable THEN jsonb_build_object('hotel_autoriza',true,'participantes_acuerdan',true) ELSE NULL END,
   'verificado_por_el_sistema',false,'plazas_de_venta_modificadas',false));
END $function$;
REVOKE ALL ON FUNCTION public.admin_set_shared_trip_room_extra_place(uuid,boolean,text,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_shared_trip_room_extra_place(uuid,boolean,text,boolean,boolean) TO authenticated;