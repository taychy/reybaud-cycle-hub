-- Preparar mi camp para externos: mismo motor, autorizado solo por el token individual de ESA reserva.
ALTER TABLE public.trip_camp_extra_requests ALTER COLUMN requested_by DROP NOT NULL;
ALTER TABLE public.trip_camp_extra_requests DROP CONSTRAINT IF EXISTS trip_camp_req_requester_chk;
ALTER TABLE public.trip_camp_extra_requests ADD CONSTRAINT trip_camp_req_requester_chk CHECK (requested_by IS NOT NULL OR alumno_id IS NULL);

-- El token viaja solo dentro de la transacción y siempre se vuelve a comparar con la reserva: nunca alcanza con el ID.
CREATE OR REPLACE FUNCTION public._trip_camp_token_ok(r public.event_reservations)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE t text := coalesce(current_setting('app.camp_prep_token', true), '');
BEGIN
 IF length(t) < 32 OR r.id IS NULL OR r.alumno_id IS NOT NULL OR r.external_participant_id IS NULL THEN RETURN false; END IF;
 RETURN coalesce(r.access_token = t, false)
   OR EXISTS(SELECT 1 FROM public.event_external_participants x WHERE x.id = r.external_participant_id AND x.access_token = t);
END $$;
REVOKE ALL ON FUNCTION public._trip_camp_token_ok(public.event_reservations) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._trip_camp_prep_res(p_reservation_id uuid, p_write boolean)
RETURNS public.event_reservations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; scoped boolean; owner boolean := false; tok boolean;
BEGIN
 IF auth.uid() IS NULL AND length(coalesce(current_setting('app.camp_prep_token', true), '')) < 32 THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_write THEN SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 ELSE SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id; END IF;
 scoped := FOUND AND r.created_by='public_assisted'
   AND EXISTS(SELECT 1 FROM public.trip_camp_prep_events s WHERE s.event_id=r.event_id)
   AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id);
 IF auth.uid() IS NOT NULL THEN
  owner := coalesce(scoped AND r.alumno_id IS NOT NULL AND r.alumno_id=public.current_alumno_id() AND public.student_portal_data_allowed(),false);
 END IF;
 tok := coalesce(scoped AND public._trip_camp_token_ok(r), false);
 IF NOT owner AND NOT tok AND NOT coalesce(scoped AND NOT p_write AND public._trip_camp_admin(),false) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_write AND (r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','expirada','rechazada')) THEN RAISE EXCEPTION 'La reserva está cancelada o vencida: no admite cambios'; END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public._trip_camp_prep_res(uuid,boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_trip_camp_prep(p_reservation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; s public.trip_camp_prep_events; e record;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,false);
 SELECT * INTO s FROM public.trip_camp_prep_events WHERE event_id=r.event_id;
 SELECT date AS d0, end_date AS d1 INTO e FROM public.events WHERE id=r.event_id;
 RETURN jsonb_build_object('reservation_id',r.id,'event_id',r.event_id,
  'editable', r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','expirada','rechazada')
     AND (coalesce(r.alumno_id=public.current_alumno_id(),false) OR public._trip_camp_token_ok(r)),
  'extra_night_date', s.extra_night_date, 'event_start', e.d0, 'event_end', e.d1,
  'prep', coalesce((SELECT data FROM public.reservation_checklist_data WHERE reservation_id=r.id AND step_key='camp_prep'),'{}'),
  'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'nombre',a.nombre,'descripcion',a.descripcion,'categoria',a.categoria,
      'kind',ru.kind,'meal_slot',ru.meal_slot,'per_date',ru.per_date,'fixed_date',ru.fixed_date,'nota',ru.nota,
      'state',x.st,'precio',CASE WHEN x.st IN ('disponible','agotado') THEN a.precio END,'currency',a.currency,
      'max',CASE WHEN ru.per_date THEN 1 ELSE coalesce(a.max_por_participante,1) END) ORDER BY a.sort_order,a.nombre)
    FROM public.event_addons a JOIN public.trip_camp_extra_rules ru ON ru.addon_id=a.id
    CROSS JOIN LATERAL (SELECT public._trip_camp_extra_state(r,a) st) x WHERE a.event_id=r.event_id AND x.st IS NOT NULL),'[]'),
  'requests', coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'addon_id',q.addon_id,'nombre',q.addon_nombre,'meal_slot',q.meal_slot,'service_date',q.service_date,
      'cantidad',q.cantidad,'unit_price',q.unit_price,'currency',q.currency,'status',q.status,'decision_note',q.decision_note,'created_at',q.created_at) ORDER BY q.created_at,q.id)
    FROM public.trip_camp_extra_requests q WHERE q.reservation_id=r.id AND q.status<>'retirada'),'[]'));
END $$;
REVOKE ALL ON FUNCTION public.get_my_trip_camp_prep(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_trip_camp_prep(uuid) TO authenticated, service_role;

-- Entradas por enlace privado: fijan el token para la transacción y delegan en el motor existente.
CREATE OR REPLACE FUNCTION public.guest_get_trip_camp_prep(p_token text, p_reservation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE out jsonb;
BEGIN
 IF p_token IS NULL OR length(p_token) < 32 THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.camp_prep_token', p_token, true);
 out := public.get_my_trip_camp_prep(p_reservation_id);
 PERFORM set_config('app.camp_prep_token', '', true);
 RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.guest_save_trip_camp_prep(p_token text, p_reservation_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE out jsonb;
BEGIN
 IF p_token IS NULL OR length(p_token) < 32 THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.camp_prep_token', p_token, true);
 out := public.save_my_trip_camp_prep(p_reservation_id, p_data);
 PERFORM set_config('app.camp_prep_token', '', true);
 RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.guest_request_trip_camp_extra(p_token text, p_reservation_id uuid, p_addon_id uuid, p_cantidad integer, p_expected_price numeric, p_service_date date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE out jsonb;
BEGIN
 IF p_token IS NULL OR length(p_token) < 32 THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.camp_prep_token', p_token, true);
 out := public.request_my_trip_camp_extra(p_reservation_id, p_addon_id, p_cantidad, p_expected_price, p_service_date);
 PERFORM set_config('app.camp_prep_token', '', true);
 RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.guest_withdraw_trip_camp_extra(p_token text, p_reservation_id uuid, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE out jsonb;
BEGIN
 IF p_token IS NULL OR length(p_token) < 32 THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.camp_prep_token', p_token, true);
 out := public.withdraw_my_trip_camp_extra(p_reservation_id, p_request_id);
 PERFORM set_config('app.camp_prep_token', '', true);
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.guest_get_trip_camp_prep(text,uuid), public.guest_save_trip_camp_prep(text,uuid,jsonb),
 public.guest_request_trip_camp_extra(text,uuid,uuid,integer,numeric,date), public.guest_withdraw_trip_camp_extra(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_get_trip_camp_prep(text,uuid), public.guest_save_trip_camp_prep(text,uuid,jsonb),
 public.guest_request_trip_camp_extra(text,uuid,uuid,integer,numeric,date), public.guest_withdraw_trip_camp_extra(text,uuid,uuid) TO anon, authenticated, service_role;