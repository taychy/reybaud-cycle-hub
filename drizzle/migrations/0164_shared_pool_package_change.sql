-- Shared-pool trips: standard availability and audited admin package change use the pool capacity engine.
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
REVOKE ALL ON FUNCTION public._trip_request_capacity(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_trip_request_capacity(p_event_id uuid, p_package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN RETURN public._trip_request_capacity(p_event_id,p_package_id,NULL) - 'limit_reason' - 'group_key'; END $function$;

CREATE OR REPLACE FUNCTION public.get_package_available_spots(p_package_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_total_capacity integer; v_taken integer; v_unassigned integer; v_group text; v_pkg_ids uuid[]; v_event uuid; v_opening jsonb;
BEGIN
  SELECT ep.event_id, NULLIF(btrim(lower(ep.lodging_group_key)), '') INTO v_event, v_group FROM public.event_packages ep WHERE ep.id = p_package_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF EXISTS (SELECT 1 FROM public.trip_capacity_packages m JOIN public.trip_capacity_events e ON e.pool_id = m.pool_id AND e.event_id = v_event WHERE m.package_id = p_package_id) THEN
    RETURN coalesce((public._trip_request_capacity(v_event, p_package_id, NULL)->>'remaining')::integer, 0);
  END IF;
  IF EXISTS (SELECT 1 FROM public.event_booking_openings WHERE event_id = v_event) THEN
    v_opening := public.event_booking_opening_status(v_event);
    IF NOT coalesce((v_opening->>'enabled')::boolean,false) OR NOT coalesce((v_opening->>'ready')::boolean,false) THEN RETURN 0; END IF;
    RETURN greatest(coalesce((v_opening->>'available')::integer,0),0);
  END IF;
  IF v_group IS NULL THEN v_pkg_ids := ARRAY[p_package_id];
  ELSE
    SELECT array_agg(ep.id) INTO v_pkg_ids FROM public.event_packages ep
     WHERE NULLIF(btrim(lower(ep.lodging_group_key)), '') = v_group AND ep.event_id = v_event;
  END IF;
  SELECT COALESCE(SUM(capacidad), 0) INTO v_total_capacity FROM public.event_rooms WHERE package_id = ANY(v_pkg_ids);
  IF v_total_capacity = 0 THEN RETURN 0; END IF;
  SELECT COUNT(*) INTO v_taken FROM public.event_room_assignments era
  JOIN public.event_rooms er ON er.id = era.room_id
  JOIN public.event_reservations res ON res.id = era.reservation_id
  WHERE er.package_id = ANY(v_pkg_ids) AND res.reservation_status NOT IN ('cancelada','rechazada','expirada');
  SELECT COUNT(*) INTO v_unassigned FROM public.event_reservations res
  WHERE res.package_id = ANY(v_pkg_ids) AND res.reservation_status NOT IN ('cancelada','rechazada','expirada')
    AND NOT EXISTS (SELECT 1 FROM public.event_room_assignments era WHERE era.reservation_id = res.id)
    AND NOT EXISTS (SELECT 1 FROM public.rescheduling_seat_releases s WHERE s.source_reservation_id = res.id AND s.state IN ('liberada','ofrecida','ocupada'));
  RETURN GREATEST(v_total_capacity - v_taken - v_unassigned, 0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_package_availability_breakdown(p_package_id uuid)
 RETURNS TABLE(tipo text, genero text, capacity integer, taken integer, available integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_sin_aloj boolean; v_cupo integer; v_group text; v_pkg_ids uuid[]; v_cap jsonb;
BEGIN
  SELECT public._trip_request_capacity(ep.event_id, ep.id, NULL) INTO v_cap FROM public.event_packages ep
   WHERE ep.id = p_package_id AND EXISTS (SELECT 1 FROM public.trip_capacity_packages m JOIN public.trip_capacity_events e ON e.pool_id = m.pool_id AND e.event_id = ep.event_id WHERE m.package_id = ep.id);
  IF v_cap IS NOT NULL THEN
    IF coalesce((v_cap->>'ok')::boolean,false) THEN
      RETURN QUERY SELECT 'pool'::text, 'mixta'::text, (v_cap->>'group_capacity')::int,
        greatest((v_cap->>'group_capacity')::int - (v_cap->>'remaining')::int, 0), (v_cap->>'remaining')::int;
    END IF;
    RETURN;
  END IF;
  SELECT ep.sin_alojamiento, COALESCE(ep.cupo, 0), NULLIF(btrim(lower(ep.lodging_group_key)), '')
    INTO v_sin_aloj, v_cupo, v_group FROM public.event_packages ep WHERE ep.id = p_package_id;
  IF v_group IS NULL THEN v_pkg_ids := ARRAY[p_package_id];
  ELSE
    SELECT array_agg(ep.id) INTO v_pkg_ids FROM public.event_packages ep
    WHERE NULLIF(btrim(lower(ep.lodging_group_key)), '') = v_group
      AND ep.event_id = (SELECT event_id FROM public.event_packages WHERE id = p_package_id);
  END IF;
  IF v_sin_aloj THEN
    RETURN QUERY
      WITH t AS (SELECT COUNT(*)::int AS n FROM public.event_reservations res
        WHERE res.package_id = p_package_id AND res.reservation_status NOT IN ('cancelada','rechazada','expirada'))
      SELECT 'dia'::text, 'mixta'::text, v_cupo, t.n, GREATEST(v_cupo - t.n, 0) FROM t;
    RETURN;
  END IF;
  RETURN QUERY
    WITH rooms AS (
      SELECT er.id, COALESCE(er.tipo, 'otro') AS tipo, COALESCE(er.genero, 'mixta') AS genero, er.capacidad
      FROM public.event_rooms er WHERE er.package_id = ANY(v_pkg_ids)
    ),
    tk AS (
      SELECT er.id AS room_id, COUNT(res.id)::int AS taken
      FROM rooms er
      LEFT JOIN public.event_room_assignments era ON era.room_id = er.id
      LEFT JOIN public.event_reservations res ON res.id = era.reservation_id
        AND res.reservation_status NOT IN ('cancelada','rechazada','expirada')
      GROUP BY er.id
    ),
    base AS (
      SELECT r.tipo, r.genero, SUM(r.capacidad)::int AS capacity, SUM(COALESCE(t.taken,0))::int AS taken
      FROM rooms r LEFT JOIN tk t ON t.room_id = r.id GROUP BY r.tipo, r.genero
    ),
    un AS (
      SELECT CASE res.genero_habitacion WHEN 'femenina' THEN 'mujeres' WHEN 'masculina' THEN 'varones' WHEN 'mixta' THEN 'mixto' ELSE '*' END AS g, COUNT(*)::int AS n
      FROM public.event_reservations res
      WHERE res.package_id = ANY(v_pkg_ids) AND res.reservation_status NOT IN ('cancelada','rechazada','expirada')
        AND NOT EXISTS (SELECT 1 FROM public.event_room_assignments era WHERE era.reservation_id = res.id)
        AND NOT EXISTS (SELECT 1 FROM public.rescheduling_seat_releases s WHERE s.source_reservation_id = res.id AND s.state IN ('liberada','ofrecida','ocupada'))
      GROUP BY 1
    ),
    ranked AS (
      SELECT b.*, row_number() OVER (PARTITION BY b.genero ORDER BY b.capacity - b.taken DESC, b.tipo) AS rn,
             row_number() OVER (ORDER BY b.capacity - b.taken DESC, b.tipo, b.genero) AS rn_all
      FROM base b
    ),
    adj AS (
      SELECT r.tipo, r.genero, r.capacity,
        (r.taken
         + CASE WHEN r.rn = 1 THEN COALESCE((SELECT u.n FROM un u WHERE u.g = r.genero), 0) ELSE 0 END
         + CASE WHEN r.rn_all = 1 THEN COALESCE((SELECT SUM(u.n) FROM un u WHERE u.g NOT IN (SELECT b.genero FROM base b)), 0) ELSE 0 END)::int AS taken
      FROM ranked r
    )
    SELECT a.tipo, a.genero, a.capacity, a.taken, GREATEST(a.capacity - a.taken, 0)::int FROM adj a
    ORDER BY a.tipo, a.genero;
END;
$function$;

CREATE OR REPLACE FUNCTION public.evaluate_room_impact(p_reservation_id uuid, p_package_nuevo_id uuid, p_roommate_propuesto_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reservation record;
  v_pkg_actual record;
  v_pkg_nuevo record;
  v_status text := 'auto_applicable';
  v_razones text[] := ARRAY[]::text[];
  v_compa_count integer;
  v_pers_habitacion_actual integer;
  v_pers_habitacion_nueva integer;
  v_roommate_valido boolean := NULL;
  v_pool uuid; v_unit record; v_dest_group text; v_shared jsonb := '{}'::jsonb; v_names text[]; v_admin boolean;
BEGIN
  SELECT * INTO v_reservation FROM public.event_reservations WHERE id = p_reservation_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','no_posible','razones', to_jsonb(ARRAY['Reserva no encontrada']));
  END IF;

  SELECT * INTO v_pkg_actual FROM public.event_packages WHERE id = v_reservation.package_id;
  SELECT * INTO v_pkg_nuevo FROM public.event_packages WHERE id = p_package_nuevo_id;

  IF v_pkg_nuevo IS NULL THEN
    RETURN jsonb_build_object('status','no_posible','razones', to_jsonb(ARRAY['Paquete destino no existe']));
  END IF;

  v_pers_habitacion_actual := COALESCE(v_pkg_actual.personas_por_habitacion, 1);
  v_pers_habitacion_nueva := COALESCE(v_pkg_nuevo.personas_por_habitacion, 1);

  -- ¿Sale de una habitación compartida?
  IF v_pers_habitacion_actual > 1 THEN
    SELECT COUNT(*) INTO v_compa_count
    FROM public.reservation_roommates
    WHERE reservation_id = p_reservation_id
      AND alumno_id IS NOT NULL;
    IF v_compa_count > 0 AND v_pers_habitacion_nueva <> v_pers_habitacion_actual THEN
      v_status := 'requiere_aprobacion';
      v_razones := array_append(v_razones,
        'Este cambio deja plazas libres en tu habitación actual compartida');
    END IF;
  END IF;

  -- ¿Entra a compartida y no propone roommate?
  IF v_pers_habitacion_nueva > 1 AND p_roommate_propuesto_id IS NULL THEN
    IF v_pers_habitacion_actual <= 1 THEN
      v_status := CASE WHEN v_status = 'auto_applicable' THEN 'requiere_aprobacion' ELSE v_status END;
      v_razones := array_append(v_razones,
        'Al pasar a habitación compartida necesitás proponer un compañero o esperar asignación admin');
    END IF;
  END IF;

  -- Validar roommate propuesto
  IF p_roommate_propuesto_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.event_reservations
      WHERE alumno_id = p_roommate_propuesto_id
        AND event_id = v_reservation.event_id
        AND reservation_status NOT IN ('cancelada','rechazada','expirada')
    ) THEN
      v_roommate_valido := true;
    ELSE
      v_roommate_valido := false;
      v_status := 'no_posible';
      v_razones := array_append(v_razones,
        'El compañero propuesto no está inscripto en el evento');
    END IF;
  END IF;

  SELECT e.pool_id INTO v_pool FROM public.trip_capacity_events e WHERE e.event_id = v_reservation.event_id;
  IF v_pool IS NOT NULL THEN
    v_admin := auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
    SELECT m.group_key INTO v_dest_group FROM public.trip_capacity_packages m WHERE m.package_id = p_package_nuevo_id AND m.pool_id = v_pool;
    SELECT a.id AS assignment_id, er.id AS room_id, coalesce(nullif(btrim(er.nombre_real),''), er.nombre) AS label, er.trip_group_key INTO v_unit
      FROM public.event_room_assignments a JOIN public.event_rooms er ON er.id = a.room_id
     WHERE a.reservation_id = p_reservation_id AND er.trip_pool_id = v_pool;
    IF v_unit.room_id IS NOT NULL THEN
      SELECT array_agg(coalesce(nullif(btrim(coalesce(x.external_first_name,'')||' '||coalesce(x.external_last_name,'')),''), al.nombre, 'Participante') ORDER BY x.created_at) INTO v_names
        FROM public.event_room_assignments a2 JOIN public.event_reservations x ON x.id = a2.reservation_id LEFT JOIN public.alumnos al ON al.id = x.alumno_id
       WHERE a2.room_id = v_unit.room_id AND a2.reservation_id <> p_reservation_id AND x.cancelled_at IS NULL AND x.reservation_status NOT IN ('cancelada','rechazada');
      IF v_unit.trip_group_key IS DISTINCT FROM v_dest_group THEN
        IF v_status = 'auto_applicable' THEN v_status := 'requiere_aprobacion'; END IF;
        v_razones := array_append(v_razones, format('La unidad asignada (%s) no corresponde al nuevo tipo de alojamiento: se libera esta asignación de forma auditada. %s',
          v_unit.label, CASE WHEN coalesce(array_length(v_names,1),0) > 0 THEN format('Los otros %s ocupante(s) de la unidad no se mueven.', array_length(v_names,1)) ELSE 'La unidad queda sin ocupantes.' END));
      END IF;
    END IF;
    v_shared := jsonb_build_object('shared_pool', true, 'grupo_destino', v_dest_group,
      'unidad_actual', CASE WHEN v_unit.room_id IS NOT NULL THEN jsonb_build_object('room_id', v_unit.room_id, 'nombre', v_unit.label, 'grupo', v_unit.trip_group_key) END,
      'libera_asignacion', v_unit.room_id IS NOT NULL AND v_unit.trip_group_key IS DISTINCT FROM v_dest_group,
      'otros_ocupantes', coalesce(array_length(v_names,1),0),
      'otros_ocupantes_nombres', CASE WHEN v_admin THEN to_jsonb(coalesce(v_names, ARRAY[]::text[])) ELSE '[]'::jsonb END);
  END IF;

  RETURN v_shared || jsonb_build_object(
    'status', v_status,
    'habitacion_origen', jsonb_build_object(
      'tipo', v_pkg_actual.nombre,
      'personas', v_pers_habitacion_actual,
      'companeros_asignados', COALESCE(v_compa_count, 0)
    ),
    'habitacion_destino', jsonb_build_object(
      'tipo', v_pkg_nuevo.nombre,
      'personas', v_pers_habitacion_nueva
    ),
    'roommate_propuesto_valido', v_roommate_valido,
    'razones', to_jsonb(v_razones)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.preview_package_change(p_reservation_id uuid, p_package_nuevo_id uuid, p_roommate_propuesto_id uuid DEFAULT NULL::uuid, p_price_override numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reservation record;
  v_event record;
  v_pkg_actual record;
  v_pkg_nuevo record;
  v_precio_actual numeric;
  v_precio_nuevo numeric;
  v_currency_nuevo text;
  v_stage_id uuid;
  v_stage_nombre text;
  v_available_spots integer;
  v_total_capacity integer;
  v_amount_paid numeric;
  v_diff numeric;
  v_credit numeric := 0;
  v_debit numeric := 0;
  v_credit_reason text := NULL;
  v_room jsonb;
  v_status text := 'auto_applicable';
  v_clasif text;
  v_warnings text[] := ARRAY[]::text[];
  v_blockers text[] := ARRAY[]::text[];
  v_days_to_event integer;
  v_token text;
  v_price_source text := 'stage_vigente';
  v_addons_total numeric := 0;
  v_total_nuevo numeric := 0;
  v_effective_start date;
  v_assigned integer := 0;
  v_unassigned integer := 0;
  v_today date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  v_pool uuid; v_cap jsonb; v_is_admin boolean; v_dest_group text; v_plan_n integer; v_plan_n2 integer;
BEGIN
  SELECT * INTO v_reservation FROM public.event_reservations WHERE id = p_reservation_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','no_posible','blockers', to_jsonb(ARRAY['Reserva no encontrada']));
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_reservation.event_id;
  SELECT * INTO v_pkg_actual FROM public.event_packages WHERE id = v_reservation.package_id;
  SELECT * INTO v_pkg_nuevo FROM public.event_packages WHERE id = p_package_nuevo_id;

  IF v_pkg_nuevo IS NULL OR v_pkg_nuevo.activo = false THEN
    v_blockers := array_append(v_blockers, 'El paquete destino no existe o está inactivo');
  END IF;
  IF p_package_nuevo_id = v_reservation.package_id AND p_price_override IS NULL THEN
    v_blockers := array_append(v_blockers, 'Ya tenés este paquete');
  END IF;
  IF v_reservation.reservation_status IN ('cancelada','rechazada','expirada') THEN
    v_blockers := array_append(v_blockers, 'Esta reserva no admite modificaciones');
  END IF;
  SELECT COALESCE(c.proposed_start, v_event.date) INTO v_effective_start
  FROM (SELECT 1) x
  LEFT JOIN public.event_rescheduling_campaigns c
    ON c.event_id = v_event.id AND c.public_enabled = true AND c.proposed_start IS NOT NULL;
  IF v_effective_start IS NULL THEN v_effective_start := v_event.date; END IF;

  IF v_event.bloquear_cambios_despues_de_inicio
     AND v_effective_start IS NOT NULL AND v_effective_start <= v_today THEN
    v_blockers := array_append(v_blockers, 'El evento ya inició; solicitá cambios manuales al admin');
  END IF;
  IF EXISTS (SELECT 1 FROM public.event_package_change_requests
             WHERE reservation_id = p_reservation_id AND estado = 'pendiente') THEN
    v_blockers := array_append(v_blockers, 'Ya tenés una solicitud pendiente para esta reserva');
  END IF;

  SELECT e.pool_id INTO v_pool FROM public.trip_capacity_events e WHERE e.event_id = v_reservation.event_id;
  IF v_pool IS NOT NULL THEN
    -- Inventario compartido: misma fuente de cupo que la inscripción, sin contar dos veces la reserva de origen.
    v_is_admin := auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
    IF NOT v_is_admin THEN
      v_blockers := array_append(v_blockers, 'Los cambios de paquete de este viaje se gestionan con Administración');
    END IF;
    IF NOT public._trip_native_flow_assisted(p_reservation_id, v_reservation.event_id) THEN
      v_blockers := array_append(v_blockers, 'Esta reserva no opera por el circuito estándar de Eventos y Viajes; el cambio de paquete no está habilitado');
    END IF;
    IF p_price_override IS NOT NULL THEN
      v_blockers := array_append(v_blockers, 'Precio manual no disponible en este viaje: se aplica la tarifa vigente del paquete destino');
    END IF;
    SELECT m.group_key INTO v_dest_group FROM public.trip_capacity_packages m JOIN public.event_packages p ON p.id = m.package_id
     WHERE m.package_id = p_package_nuevo_id AND m.pool_id = v_pool AND p.event_id = v_reservation.event_id;
    IF v_dest_group IS NULL THEN
      v_blockers := array_append(v_blockers, 'El paquete destino no pertenece a este viaje ni a su inventario compartido');
    ELSIF p_package_nuevo_id IS DISTINCT FROM v_reservation.package_id THEN
      v_cap := public._trip_request_capacity(v_reservation.event_id, p_package_nuevo_id, p_reservation_id);
      v_total_capacity := coalesce((v_cap->>'group_capacity')::integer, 0);
      v_available_spots := coalesce((v_cap->>'remaining')::integer, 0);
      IF v_available_spots <= 0 THEN
        v_blockers := array_append(v_blockers, 'Sin plazas para este cambio: ' || coalesce(v_cap->>'limit_reason', 'inventario compartido completo'));
      END IF;
      IF v_reservation.payment_plan_id IS NOT NULL THEN
        SELECT count(*) FILTER (WHERE d.nombre IS NOT DISTINCT FROM o.nombre), count(*) INTO v_plan_n, v_plan_n2
          FROM public.event_package_payment_plans d JOIN public.event_package_payment_plans o ON o.id = v_reservation.payment_plan_id
         WHERE d.package_id = p_package_nuevo_id AND d.activo = true AND d.cantidad_cuotas IS NOT DISTINCT FROM o.cantidad_cuotas;
        IF v_plan_n <> 1 AND v_plan_n2 <> 1 THEN
          v_blockers := array_append(v_blockers, 'El paquete destino no tiene un único plan de pagos equivalente al de la reserva; definilo antes de cambiar');
        END IF;
      END IF;
    END IF;
  ELSE
    SELECT COALESCE(SUM(capacidad), 0) INTO v_total_capacity
    FROM public.event_rooms WHERE package_id = p_package_nuevo_id;

    v_available_spots := public.get_package_available_spots(p_package_nuevo_id);

    IF p_package_nuevo_id <> COALESCE(v_reservation.package_id, '00000000-0000-0000-0000-000000000000'::uuid) THEN
      IF v_total_capacity = 0 THEN
        v_blockers := array_append(v_blockers, 'El paquete destino no tiene habitaciones cargadas en Alojamiento — cargá al menos una para poder venderlo');
      ELSIF v_available_spots <= 0 THEN
        SELECT COUNT(*) INTO v_assigned FROM public.event_room_assignments era
          JOIN public.event_rooms er ON er.id = era.room_id
          JOIN public.event_reservations res ON res.id = era.reservation_id
         WHERE er.package_id = p_package_nuevo_id AND res.reservation_status NOT IN ('cancelada','rechazada','expirada');
        SELECT COUNT(*) INTO v_unassigned FROM public.event_reservations res
         WHERE res.package_id = p_package_nuevo_id AND res.id <> p_reservation_id
           AND res.reservation_status NOT IN ('cancelada','rechazada','expirada')
           AND NOT EXISTS (SELECT 1 FROM public.event_room_assignments era WHERE era.reservation_id = res.id)
           AND NOT EXISTS (SELECT 1 FROM public.rescheduling_seat_releases s WHERE s.source_reservation_id = res.id AND s.state IN ('liberada','ofrecida','ocupada'));
        v_blockers := array_append(v_blockers, format(
          'Sin cupo comercial en el paquete destino: %s plazas físicas, %s con persona asignada y %s reserva(s) activa(s) sin habitación que ya ocupan cupo%s',
          v_total_capacity, v_assigned, v_unassigned,
          CASE WHEN v_total_capacity - v_assigned > 0
            THEN format('. Hay %s habitación(es) físicamente libre(s), pero están comprometidas por esas reservas sin habitación; revisá Alojamiento', v_total_capacity - v_assigned)
            ELSE '' END));
      END IF;
    END IF;
  END IF;

  IF array_length(v_blockers,1) > 0 THEN
    RETURN jsonb_build_object('status','no_posible','blockers', to_jsonb(v_blockers),
      'package_actual', to_jsonb(v_pkg_actual),'package_nuevo', to_jsonb(v_pkg_nuevo));
  END IF;

  IF p_price_override IS NOT NULL THEN
    v_precio_nuevo := p_price_override;
    v_currency_nuevo := COALESCE(v_reservation.currency_snapshot, v_event.currency, 'ARS');
    v_stage_id := NULL;
    v_stage_nombre := 'Precio manual (admin)';
    v_price_source := 'manual';
  ELSE
    SELECT precio, currency, stage_id, stage_nombre
      INTO v_precio_nuevo, v_currency_nuevo, v_stage_id, v_stage_nombre
    FROM public.get_package_active_price(p_package_nuevo_id, now());
    IF v_stage_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.event_package_price_stages s
         WHERE s.id = v_stage_id AND s.vigente_desde <= now()
           AND (s.vigente_hasta IS NULL OR s.vigente_hasta > now())) THEN
      v_price_source := 'stage_carry_forward';
    END IF;
  END IF;

  IF v_pool IS NOT NULL AND (v_precio_nuevo IS NULL OR v_currency_nuevo IS DISTINCT FROM COALESCE(v_reservation.currency_snapshot, v_event.currency, 'ARS')) THEN
    RETURN jsonb_build_object('status','no_posible','blockers', to_jsonb(ARRAY['El paquete destino no tiene una tarifa vigente en la moneda de la reserva']));
  END IF;

  v_precio_actual := COALESCE(v_reservation.price_snapshot, v_pkg_actual.precio, 0);
  v_amount_paid := COALESCE(v_reservation.amount_paid, 0);
  v_diff := v_precio_nuevo - v_precio_actual;

  SELECT COALESCE(SUM(subtotal), 0) INTO v_addons_total
  FROM public.reservation_addons WHERE reservation_id = p_reservation_id;

  v_total_nuevo := COALESCE(v_precio_nuevo, 0) + COALESCE(v_addons_total, 0);

  IF v_diff < 0 THEN
    v_credit := GREATEST(0, v_amount_paid - v_total_nuevo);
    IF v_credit > 0 THEN
      v_credit_reason := 'El cliente pagó ' || v_amount_paid::text ||
                         ' y el nuevo total (paquete + extras) es ' || v_total_nuevo::text ||
                         '. La diferencia queda como crédito a favor.';
      v_warnings := array_append(v_warnings, 'Se generará un crédito por el excedente pagado sobre el total real');
    ELSE
      v_credit_reason := 'No se genera crédito: lo pagado no supera el nuevo total (paquete + extras). Se recalculan las cuotas pendientes.';
      v_warnings := array_append(v_warnings, 'Sin crédito: se recalculan las cuotas pendientes al nuevo total');
    END IF;
    IF NOT v_event.permitir_downgrade THEN
      RETURN jsonb_build_object('status','no_posible','blockers', to_jsonb(ARRAY['Este evento no permite bajar de paquete']));
    END IF;
  ELSIF v_diff > 0 THEN
    v_debit := v_diff;
    v_warnings := array_append(v_warnings, 'Se recalculan las cuotas pendientes con la diferencia');
  END IF;

  v_room := public.evaluate_room_impact(p_reservation_id, p_package_nuevo_id, p_roommate_propuesto_id);
  v_clasif := public.classify_package_change(p_reservation_id, p_package_nuevo_id, v_room);

  IF (v_room->>'status') = 'no_posible' THEN
    RETURN jsonb_build_object('status','no_posible',
      'blockers', to_jsonb(ARRAY['El cambio no es posible: ' || COALESCE((v_room->'razones'->>0), 'razones de habitación')]),
      'room_impact', v_room);
  END IF;

  IF v_effective_start IS NOT NULL THEN
    v_days_to_event := (v_effective_start - v_today);
    IF v_days_to_event < v_event.dias_limite_cambio_alumno THEN
      v_status := 'requiere_aprobacion';
      v_warnings := array_append(v_warnings, 'Faltan menos días que el límite permitido para autocambio');
    END IF;
  END IF;

  IF v_clasif = 'estructural' THEN
    v_status := 'requiere_aprobacion';
  END IF;

  IF v_pool IS NOT NULL THEN
    v_warnings := v_warnings || ARRAY(SELECT jsonb_array_elements_text(coalesce(v_room->'razones','[]'::jsonb)));
    v_warnings := array_append(v_warnings, 'La aceptación de condiciones registrada corresponde al paquete anterior; el cambio queda como operación administrativa auditada y no registra una nueva aceptación');
  END IF;

  v_token := md5(
    p_reservation_id::text || '|' || p_package_nuevo_id::text || '|' ||
    COALESCE(v_precio_nuevo::text,'') || '|' || COALESCE(v_currency_nuevo,'') || '|' ||
    COALESCE(v_precio_actual::text,'') || '|' || COALESCE(v_amount_paid::text,'') || '|' ||
    COALESCE(v_addons_total::text,'') || '|' || COALESCE(v_available_spots::text,'') || '|' ||
    COALESCE(v_status,'') || '|' || COALESCE(v_clasif,'') || '|' || COALESCE(p_price_override::text,''));

  RETURN jsonb_build_object(
    'status', v_status, 'clasificacion', v_clasif,
    'blockers', to_jsonb(v_blockers), 'warnings', to_jsonb(v_warnings),
    'package_actual', jsonb_build_object('id', v_pkg_actual.id,'nombre', v_pkg_actual.nombre,
      'precio_pagado_reserva', v_precio_actual,'precio_pagado', v_precio_actual,
      'personas_por_habitacion', v_pkg_actual.personas_por_habitacion,
      'currency', COALESCE(v_reservation.currency_snapshot, v_event.currency, 'ARS')),
    'package_nuevo', jsonb_build_object('id', v_pkg_nuevo.id,'nombre', v_pkg_nuevo.nombre,
      'precio_aplicable', v_precio_nuevo,'currency', v_currency_nuevo,'stage_id', v_stage_id,
      'stage_nombre', v_stage_nombre,'etapa_vigente', v_stage_nombre,'price_source', v_price_source,
      'cupos_disponibles', v_available_spots,'personas_por_habitacion', v_pkg_nuevo.personas_por_habitacion),
    'amount_paid', v_amount_paid, 'addons_total', v_addons_total, 'new_total', v_total_nuevo,
    'difference', v_diff, 'diferencia', v_diff,
    'credit_to_create', v_credit, 'credito_a_favor', v_credit,
    'credit_reason', v_credit_reason, 'credito_reason', v_credit_reason,
    'debit_to_create', v_debit, 'debito_a_cobrar', v_debit,
    'available_spots', v_available_spots, 'total_capacity', v_total_capacity,
    'room_impact', v_room, 'days_to_event', v_days_to_event,
    'effective_start', v_effective_start,
    'shared_pool', v_pool IS NOT NULL,
    'revalidation_token', v_token);
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_package_change(p_reservation_id uuid, p_package_nuevo_id uuid, p_revalidation_token text, p_request_id uuid DEFAULT NULL::uuid, p_override_plaza_libre boolean DEFAULT false, p_admin_note text DEFAULT NULL::text, p_price_override numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_preview jsonb;
  v_status text;
  v_credit numeric;
  v_debit numeric;
  v_precio_nuevo numeric;
  v_currency_nuevo text;
  v_reservation record;
  v_event record;
  v_pkg_nuevo record;
  v_is_admin boolean;
  v_adj_id uuid;
  v_relink jsonb;
  v_pool uuid; v_booking uuid; v_unit record; v_dest_group text; v_released jsonb;
BEGIN
  v_is_admin := has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid());

  IF p_price_override IS NOT NULL AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Solo un admin puede aplicar un precio manual';
  END IF;

  SELECT e.pool_id INTO v_pool FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id = r.event_id WHERE r.id = p_reservation_id;
  IF v_pool IS NOT NULL THEN
    IF auth.uid() IS NULL OR NOT v_is_admin THEN
      RAISE EXCEPTION 'Los cambios de paquete de este viaje se gestionan con Administración' USING ERRCODE = '42501';
    END IF;
    -- Serializa con inscripciones, cancelaciones y asignaciones del mismo inventario antes de revalidar y escribir.
    PERFORM 1 FROM public.trip_capacity_pools WHERE id = v_pool FOR UPDATE;
  END IF;

  SELECT * INTO v_reservation
  FROM public.event_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reserva no encontrada';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_reservation.event_id;
  SELECT * INTO v_pkg_nuevo
  FROM public.event_packages
  WHERE id = p_package_nuevo_id
  FOR UPDATE;

  v_preview := public.preview_package_change(
    p_reservation_id,
    p_package_nuevo_id,
    NULL,
    p_price_override
  );
  v_status := v_preview->>'status';

  IF v_status = 'no_posible' THEN
    RAISE EXCEPTION 'El cambio no es posible: %', v_preview->'blockers';
  END IF;

  IF (v_preview->>'revalidation_token') IS DISTINCT FROM p_revalidation_token THEN
    RAISE EXCEPTION 'El estado del paquete cambió mientras confirmabas. Recargá y volvé a intentar.';
  END IF;

  IF v_status = 'requiere_aprobacion' AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Este cambio requiere aprobación admin. Enviá una solicitud.';
  END IF;

  v_credit := COALESCE((v_preview->>'credit_to_create')::numeric, 0);
  v_debit := COALESCE((v_preview->>'debit_to_create')::numeric, 0);
  v_precio_nuevo := (v_preview->'package_nuevo'->>'precio_aplicable')::numeric;
  v_currency_nuevo := v_preview->'package_nuevo'->>'currency';

  INSERT INTO public.reservation_status_history
    (reservation_id, old_reservation_status, new_reservation_status,
     old_payment_status, new_payment_status, changed_by, changed_by_role, note)
  VALUES (
    p_reservation_id,
    v_reservation.reservation_status,
    v_reservation.reservation_status,
    v_reservation.payment_status,
    v_reservation.payment_status,
    auth.uid(),
    CASE WHEN v_is_admin THEN 'admin' ELSE 'alumno' END,
    CASE WHEN p_price_override IS NOT NULL
         THEN 'Cambio de paquete (precio manual admin)'
         ELSE 'Cambio de paquete'
    END
    || ' · de ' || COALESCE(v_reservation.package_id::text, '—')
    || ' a ' || p_package_nuevo_id::text
    || CASE WHEN p_price_override IS NOT NULL
            THEN ' · precio manual ' || p_price_override::text
            ELSE ''
       END
  );

  IF v_pool IS NOT NULL THEN
    PERFORM set_config('app.trip_package_change', p_reservation_id::text, true);
  END IF;

  -- Actualizar identidad/precio base del paquete.
  -- amount_total se recalcula después como price_snapshot + addons.
  UPDATE public.event_reservations
  SET package_id = p_package_nuevo_id,
      package_nombre_snapshot = v_pkg_nuevo.nombre,
      price_snapshot = CASE
        WHEN p_price_override IS NOT NULL THEN v_precio_nuevo
        WHEN v_event.politica_precio_cambio = 'conserva_etapa'
          THEN v_reservation.price_snapshot
        ELSE v_precio_nuevo
      END,
      currency_snapshot = v_currency_nuevo,
      updated_at = now()
  WHERE id = p_reservation_id;

  PERFORM public.recalculate_reservation_amount_total(p_reservation_id);

  IF v_credit > 0 THEN
    INSERT INTO public.reservation_financial_adjustments
      (reservation_id, alumno_id, event_id, tipo, monto_original, monto_disponible, moneda,
       origen_cambio_id, motivo, created_by, vence_el)
    VALUES (
      p_reservation_id,
      v_reservation.alumno_id,
      v_reservation.event_id,
      'credito_por_downgrade',
      v_credit,
      v_credit,
      v_currency_nuevo,
      p_request_id,
      COALESCE(p_admin_note, 'Cambio a paquete más económico'),
      auth.uid(),
      CASE
        WHEN v_event.credito_valido_solo_en_evento
             AND v_event.date IS NOT NULL
          THEN (v_event.date::timestamptz + interval '30 days')
        ELSE NULL
      END
    )
    RETURNING id INTO v_adj_id;
  ELSIF v_debit > 0 THEN
    INSERT INTO public.reservation_financial_adjustments
      (reservation_id, alumno_id, event_id, tipo, monto_original, monto_disponible, moneda,
       origen_cambio_id, motivo, created_by)
    VALUES (
      p_reservation_id,
      v_reservation.alumno_id,
      v_reservation.event_id,
      'debito_por_upgrade',
      v_debit,
      0,
      v_currency_nuevo,
      p_request_id,
      COALESCE(p_admin_note, 'Cambio a paquete de mayor valor'),
      auth.uid()
    )
    RETURNING id INTO v_adj_id;
  END IF;

  IF p_request_id IS NOT NULL THEN
    UPDATE public.event_package_change_requests
    SET estado = 'aplicada',
        applied_at = now(),
        resolved_at = COALESCE(resolved_at, now()),
        resolved_by = COALESCE(resolved_by, auth.uid()),
        override_plaza_libre = p_override_plaza_libre,
        nota_admin = COALESCE(nota_admin, p_admin_note)
    WHERE id = p_request_id;
  END IF;

  BEGIN
    INSERT INTO public.student_activity_log
      (alumno_id, event_type, title, description, actor_id, actor_role, reference_type, reference_id)
    VALUES (
      v_reservation.alumno_id,
      'package_change',
      'Cambio de paquete aplicado',
      'De ' || COALESCE(v_reservation.package_nombre_snapshot,'—') || ' a ' || v_pkg_nuevo.nombre
        || CASE WHEN p_price_override IS NOT NULL THEN ' (precio manual)' ELSE '' END,
      auth.uid(),
      CASE WHEN v_is_admin THEN 'admin' ELSE 'alumno' END,
      'event_reservation',
      p_reservation_id
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  v_relink := public.relink_reservation_payment_plan(
    p_reservation_id,
    'Cambio de paquete: re-vinculación de plan'
  );

  IF v_pool IS NOT NULL THEN
    PERFORM set_config('app.trip_package_change', '', true);
    IF coalesce((v_relink->>'relinked')::boolean, false) = false AND coalesce(v_relink->>'reason','') NOT IN ('ya_coincide','sin_paquete_o_sin_plan') THEN
      RAISE EXCEPTION 'El plan de pagos del paquete destino no pudo vincularse de forma inequívoca (%); no se aplicó el cambio', coalesce(v_relink->>'reason','sin motivo');
    END IF;
  END IF;

  PERFORM public.rebalance_reservation_installments(p_reservation_id);
  PERFORM public.recalculate_reservation_payment_totals(p_reservation_id);

  IF v_pool IS NOT NULL THEN
    SELECT m.group_key INTO v_dest_group FROM public.trip_capacity_packages m WHERE m.package_id = p_package_nuevo_id AND m.pool_id = v_pool;
    SELECT a.id AS assignment_id, er.id AS room_id, coalesce(nullif(btrim(er.nombre_real),''), er.nombre) AS label, er.trip_group_key INTO v_unit
      FROM public.event_room_assignments a JOIN public.event_rooms er ON er.id = a.room_id
     WHERE a.reservation_id = p_reservation_id AND er.trip_pool_id = v_pool;
    IF v_unit.room_id IS NOT NULL AND v_unit.trip_group_key IS DISTINCT FROM v_dest_group THEN
      DELETE FROM public.event_room_assignments WHERE id = v_unit.assignment_id;
      v_released := jsonb_build_object('room_id', v_unit.room_id, 'unidad', v_unit.label, 'grupo', v_unit.trip_group_key);
    END IF;
    SELECT l.booking_id INTO v_booking FROM public.trip_assisted_reservations l WHERE l.reservation_id = p_reservation_id;
    INSERT INTO public.trip_assisted_history(booking_id, actor, action, details)
    VALUES (v_booking, auth.uid(), 'cambio_paquete_admin', jsonb_build_object(
      'reservation_id', p_reservation_id,
      'package_anterior', v_reservation.package_id, 'package_nuevo', p_package_nuevo_id,
      'precio_anterior', v_reservation.price_snapshot, 'precio_nuevo', v_precio_nuevo,
      'plan_anterior', v_reservation.payment_plan_id, 'plan', v_relink,
      'pagado_al_cambio', v_reservation.amount_paid,
      'credito', v_credit, 'debito', v_debit,
      'unidad_liberada', v_released,
      'condiciones', 'La aceptación registrada corresponde al paquete anterior; no se registró una nueva aceptación',
      'nota', nullif(btrim(coalesce(p_admin_note,'')),'')));
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'reservation_id', p_reservation_id,
    'new_package_id', p_package_nuevo_id,
    'adjustment_id', v_adj_id,
    'credit_created', v_credit,
    'debit_created', v_debit,
    'price_source', v_preview->'package_nuevo'->>'price_source',
    'payment_plan_relink', v_relink,
    'warning', v_relink->>'warning',
    'room_released', v_released
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public._trip_native_flow_reservation_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE paid numeric; is_admin boolean:=auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())); pc boolean:=false;
BEGIN
 PERFORM 1 FROM public.trip_capacity_pools p JOIN public.trip_capacity_events e ON e.pool_id=p.id WHERE e.event_id=OLD.event_id FOR UPDATE OF p;
 -- Cambio de paquete: solo dentro de apply_package_change (marca transaccional de la propia reserva), por Administración,
 -- hacia un paquete activo del mismo viaje e inventario, misma moneda y plan del paquete destino.
 pc:=is_admin AND current_setting('app.trip_package_change',true) IS NOT DISTINCT FROM OLD.id::text
  AND EXISTS(SELECT 1 FROM public.event_packages p JOIN public.trip_capacity_packages m ON m.package_id=p.id JOIN public.trip_capacity_events e ON e.pool_id=m.pool_id AND e.event_id=OLD.event_id WHERE p.id=NEW.package_id AND p.event_id=OLD.event_id AND p.activo)
  AND (NEW.payment_plan_id IS NOT DISTINCT FROM OLD.payment_plan_id OR EXISTS(SELECT 1 FROM public.event_package_payment_plans pl WHERE pl.id=NEW.payment_plan_id AND pl.package_id=NEW.package_id AND pl.activo));
 IF (NEW.created_by,NEW.event_id,CASE WHEN pc THEN OLD.package_id ELSE NEW.package_id END,CASE WHEN public._trip_assisted_identity_link_allowed(NEW,OLD) THEN OLD.alumno_id ELSE NEW.alumno_id END,NEW.external_participant_id,NEW.external_email,NEW.external_first_name,NEW.external_last_name,CASE WHEN pc THEN OLD.price_snapshot ELSE NEW.price_snapshot END,NEW.currency_snapshot,NEW.moneda,CASE WHEN pc THEN OLD.payment_plan_id ELSE NEW.payment_plan_id END,NEW.accepted_terms,NEW.terminos_pendientes,NEW.terminos_snapshot,NEW.terminos_aceptados_at,NEW.terminos_version_aceptada)
  IS DISTINCT FROM (OLD.created_by,OLD.event_id,OLD.package_id,OLD.alumno_id,OLD.external_participant_id,OLD.external_email,OLD.external_first_name,OLD.external_last_name,OLD.price_snapshot,OLD.currency_snapshot,OLD.moneda,OLD.payment_plan_id,OLD.accepted_terms,OLD.terminos_pendientes,OLD.terminos_snapshot,OLD.terminos_aceptados_at,OLD.terminos_version_aceptada)
  THEN RAISE EXCEPTION 'Identidad, paquete, moneda, plan y condiciones aceptadas se conservan: requieren corrección auditada'; END IF;
 IF (OLD.cancelled_at IS NOT NULL OR OLD.reservation_status IN ('cancelada','rechazada')) AND (NEW.cancelled_at,NEW.reservation_status) IS DISTINCT FROM (OLD.cancelled_at,OLD.reservation_status) THEN RAISE EXCEPTION 'No se reactiva una reserva cancelada'; END IF;
 SELECT coalesce(sum(coalesce(equivalent_amount_event_currency,amount)),0) INTO paid FROM public.reservation_payments WHERE reservation_id=NEW.id AND status='validado' AND anulado_at IS NULL;
 IF coalesce(NEW.amount_paid,0)>coalesce(OLD.amount_paid,0) AND coalesce(NEW.amount_paid,0)>paid+0.01 THEN RAISE EXCEPTION 'El importe pagado debe corresponder a pagos acreditados de esta reserva'; END IF;
 IF NEW.reservation_status IN ('confirmada','reserva_confirmada') AND coalesce(OLD.reservation_status,'') NOT IN ('confirmada','reserva_confirmada') AND paid<=0 AND NOT is_admin THEN RAISE EXCEPTION 'La reserva se confirma con un pago acreditado o por decisión de Administración'; END IF;
 RETURN NEW;
END $function$;

