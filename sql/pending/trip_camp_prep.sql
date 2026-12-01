-- PENDIENTE (no aplicado): "Preparar mi camp" para reservas de venta asistida.
-- Reutiliza reservation_checklist_data (step_key camp_prep / camp_extras); no escribe reservation_addons,
-- montos, cuotas ni pagos. Idempotente. Probado solo con fixtures: tests/sql/trip_camp_prep_pglite.mjs
CREATE OR REPLACE FUNCTION public._is_admin_caller() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) $$;
REVOKE ALL ON FUNCTION public._is_admin_caller() FROM PUBLIC, anon;

-- Acceso estrictamente por reserva individual: sesión con alumno canónico titular (o admin solo lectura).
-- Sin email, nombre, enlace grupal ni código de recuperación (este último aún no existe en producción).
CREATE OR REPLACE FUNCTION public._trip_camp_prep_res(p_reservation_id uuid, p_write boolean)
RETURNS public.event_reservations LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; owner boolean;
BEGIN
 SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id;
 owner := coalesce(FOUND AND auth.uid() IS NOT NULL AND r.alumno_id IS NOT NULL AND r.alumno_id=public.current_alumno_id()
   AND r.created_by='public_assisted' AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id),false);
 IF NOT owner AND NOT coalesce(FOUND AND NOT p_write AND public._is_admin_caller(),false) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_write AND (r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','expirada')) THEN RAISE EXCEPTION 'Reserva cancelada: sin cambios'; END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public._trip_camp_prep_res(uuid,boolean) FROM PUBLIC, anon, authenticated;

-- Estado de un extra para una reserva: incluido / disponible / agotado / a_cotizar / null (no aplica u oculto).
CREATE OR REPLACE FUNCTION public._trip_camp_extra_state(r public.event_reservations, a public.event_addons)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE pc boolean; used int;
BEGIN
 IF a.event_id<>r.event_id OR (cardinality(coalesce(a.aplica_a_paquetes,'{}'))>0 AND NOT (r.package_id = ANY(a.aplica_a_paquetes))) THEN RETURN NULL; END IF;
 SELECT coalesce(incluye_gastronomia,false) INTO pc FROM public.event_packages WHERE id=r.package_id;
 IF a.tipo='incluido' OR (a.categoria='gastronomia' AND pc) THEN RETURN 'incluido'; END IF;
 IF a.tipo<>'opcional' THEN RETURN NULL; END IF;
 IF NOT a.activo THEN RETURN CASE WHEN coalesce(a.precio,0)<=0 THEN 'a_cotizar' END; END IF;
 IF coalesce(a.precio,0)<=0 THEN RETURN 'a_cotizar'; END IF;
 IF a.stock_total IS NOT NULL THEN
  SELECT coalesce((SELECT sum(ra.cantidad) FROM public.reservation_addons ra JOIN public.event_reservations x ON x.id=ra.reservation_id WHERE ra.addon_id=a.id AND x.cancelled_at IS NULL),0)
   + coalesce((SELECT sum((c.data->'requests'->a.id::text->>'cantidad')::int) FROM public.reservation_checklist_data c JOIN public.event_reservations x ON x.id=c.reservation_id
      WHERE c.step_key='camp_extras' AND c.reservation_id<>r.id AND x.cancelled_at IS NULL AND c.data->'requests'->a.id::text->>'kind'='priced'),0) INTO used;
  IF used >= a.stock_total THEN RETURN 'agotado'; END IF;
 END IF;
 RETURN 'disponible';
END $$;
REVOKE ALL ON FUNCTION public._trip_camp_extra_state(public.event_reservations, public.event_addons) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_trip_camp_prep(p_reservation_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; night text;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,false);
 SELECT metadata->'camp_prep'->>'extra_night_interest' INTO night FROM public.events WHERE id=r.event_id;
 RETURN jsonb_build_object('reservation_id',r.id,'event_id',r.event_id,
  'editable', r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','expirada') AND coalesce(r.alumno_id=public.current_alumno_id(),false),
  'extra_night_date', night,
  'prep', coalesce((SELECT data FROM public.reservation_checklist_data WHERE reservation_id=r.id AND step_key='camp_prep'),'{}'),
  'requests', coalesce((SELECT data->'requests' FROM public.reservation_checklist_data WHERE reservation_id=r.id AND step_key='camp_extras'),'{}'),
  'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'nombre',a.nombre,'descripcion',a.descripcion,'categoria',a.categoria,
      'state',s.st,'precio',CASE WHEN s.st='disponible' THEN a.precio END,'currency',a.currency,'max',coalesce(a.max_por_participante,1),
      'contratado',coalesce((SELECT sum(cantidad) FROM public.reservation_addons WHERE reservation_id=r.id AND addon_id=a.id),0)) ORDER BY a.sort_order,a.nombre)
    FROM public.event_addons a CROSS JOIN LATERAL (SELECT public._trip_camp_extra_state(r,a) st) s WHERE a.event_id=r.event_id AND s.st IS NOT NULL),'[]'));
END $$;

CREATE OR REPLACE FUNCTION public.save_my_trip_camp_prep(p_reservation_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; night text; k text; clean jsonb := '{}';
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,true);
 PERFORM 1 FROM public.event_reservations WHERE id=r.id FOR UPDATE;
 SELECT metadata->'camp_prep'->>'extra_night_interest' INTO night FROM public.events WHERE id=r.event_id;
 IF jsonb_typeof(p_data)<>'object' THEN RAISE EXCEPTION 'Datos inválidos'; END IF;
 FOR k IN SELECT jsonb_object_keys(p_data) LOOP
  IF k NOT IN ('jersey','peloton','dieta','alergias','emergencia_nombre','emergencia_telefono','bici_transporte_interes','habitacion_preferencia','noche_extra_interes') THEN RAISE EXCEPTION 'Campo no permitido: %',k; END IF;
 END LOOP;
 IF p_data ? 'jersey' AND p_data->>'jersey' NOT IN ('XS','S','M','L','XL','XXL','3XL') THEN RAISE EXCEPTION 'Talle inválido'; END IF;
 IF p_data ? 'peloton' AND p_data->>'peloton' NOT IN ('G1','G2','G3','G4','no_se') THEN RAISE EXCEPTION 'Pelotón inválido'; END IF;
 IF p_data ? 'noche_extra_interes' AND night IS NULL THEN RAISE EXCEPTION 'Noche extra no disponible para este camp'; END IF;
 FOR k IN SELECT unnest(ARRAY['dieta','alergias','emergencia_nombre','emergencia_telefono','habitacion_preferencia']) LOOP
  IF length(coalesce(p_data->>k,''))>300 THEN RAISE EXCEPTION 'Texto demasiado largo'; END IF;
 END LOOP;
 FOR k IN SELECT unnest(ARRAY['bici_transporte_interes','noche_extra_interes']) LOOP
  IF p_data ? k AND jsonb_typeof(p_data->k)<>'boolean' THEN RAISE EXCEPTION 'Valor inválido'; END IF;
 END LOOP;
 SELECT jsonb_object_agg(key, CASE WHEN jsonb_typeof(value)='string' THEN to_jsonb(btrim(value#>>'{}')) ELSE value END) INTO clean FROM jsonb_each(p_data);
 PERFORM set_config('app.camp_prep','on',true);
 INSERT INTO public.reservation_checklist_data(reservation_id,alumno_id,step_key,data,completed)
 VALUES (r.id,r.alumno_id,'camp_prep',coalesce(clean,'{}'),coalesce(clean ? 'jersey' AND clean ? 'peloton' AND clean ? 'emergencia_telefono',false))
 ON CONFLICT (reservation_id,step_key) DO UPDATE SET data=EXCLUDED.data, completed=EXCLUDED.completed, alumno_id=EXCLUDED.alumno_id;
 PERFORM set_config('app.camp_prep','',true);
 RETURN public.get_my_trip_camp_prep(r.id);
END $$;

-- Pedido de extra: con precio = solicitud con snapshot (administración lo confirma); sin precio = interés sin cargo.
-- Nunca suma al saldo ni escribe reservation_addons (el contrato asistido aceptado es inmutable).
CREATE OR REPLACE FUNCTION public.set_my_trip_camp_extra(p_reservation_id uuid, p_addon_id uuid, p_cantidad integer, p_expected_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; a public.event_addons; st text; reqs jsonb;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,true);
 PERFORM 1 FROM public.event_reservations WHERE id=r.id FOR UPDATE;
 SELECT * INTO a FROM public.event_addons WHERE id=p_addon_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Extra inexistente'; END IF;
 IF p_cantidad IS NULL OR p_cantidad<0 THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
 reqs := coalesce((SELECT data->'requests' FROM public.reservation_checklist_data WHERE reservation_id=r.id AND step_key='camp_extras'),'{}');
 IF p_cantidad=0 THEN reqs := reqs - a.id::text;
 ELSE
  st := public._trip_camp_extra_state(r,a);
  IF st IS NULL THEN RAISE EXCEPTION 'Extra no disponible para este paquete'; END IF;
  IF st='incluido' THEN RAISE EXCEPTION 'Ya está incluido en tu paquete'; END IF;
  IF st='agotado' THEN RAISE EXCEPTION 'Sin cupo para este extra'; END IF;
  IF p_cantidad > coalesce(a.max_por_participante,1) THEN RAISE EXCEPTION 'Supera el máximo por persona'; END IF;
  IF EXISTS(SELECT 1 FROM public.reservation_addons WHERE reservation_id=r.id AND addon_id=a.id) THEN RAISE EXCEPTION 'Ya figura en tu reserva'; END IF;
  IF st='disponible' AND p_expected_price IS DISTINCT FROM a.precio THEN RAISE EXCEPTION 'El precio cambió; actualizá la página'; END IF;
  IF st='a_cotizar' AND coalesce(p_expected_price,0)<>0 THEN RAISE EXCEPTION 'Extra a cotizar: sin precio'; END IF;
  IF st='disponible' AND a.stock_total IS NOT NULL AND p_cantidad > a.stock_total - coalesce((SELECT sum(ra.cantidad) FROM public.reservation_addons ra JOIN public.event_reservations x ON x.id=ra.reservation_id WHERE ra.addon_id=a.id AND x.cancelled_at IS NULL),0)
     - coalesce((SELECT sum((c.data->'requests'->a.id::text->>'cantidad')::int) FROM public.reservation_checklist_data c JOIN public.event_reservations x ON x.id=c.reservation_id WHERE c.step_key='camp_extras' AND c.reservation_id<>r.id AND x.cancelled_at IS NULL AND c.data->'requests'->a.id::text->>'kind'='priced'),0)
  THEN RAISE EXCEPTION 'Sin cupo para este extra'; END IF;
  reqs := reqs || jsonb_build_object(a.id::text, jsonb_build_object('kind',CASE WHEN st='disponible' THEN 'priced' ELSE 'interest' END,'cantidad',p_cantidad,
     'precio',CASE WHEN st='disponible' THEN a.precio END,'currency',a.currency,'event_id',r.event_id,'nombre',a.nombre,'at',now()));
 END IF;
 PERFORM set_config('app.camp_prep','on',true);
 INSERT INTO public.reservation_checklist_data(reservation_id,alumno_id,step_key,data,completed)
 VALUES (r.id,r.alumno_id,'camp_extras',jsonb_build_object('requests',reqs),false)
 ON CONFLICT (reservation_id,step_key) DO UPDATE SET data=EXCLUDED.data, alumno_id=EXCLUDED.alumno_id;
 PERFORM set_config('app.camp_prep','',true);
 RETURN public.get_my_trip_camp_prep(r.id);
END $$;

REVOKE ALL ON FUNCTION public.get_my_trip_camp_prep(uuid), public.save_my_trip_camp_prep(uuid,jsonb), public.set_my_trip_camp_extra(uuid,uuid,integer,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_trip_camp_prep(uuid), public.save_my_trip_camp_prep(uuid,jsonb), public.set_my_trip_camp_extra(uuid,uuid,integer,numeric) TO authenticated;

-- Guardas: los pasos camp_* solo por RPC (las políticas de alumno permiten escribir checklist directo);
-- reservation_addons de reservas asistidas solo por administración (las políticas de alumno aceptan precio del cliente).
CREATE OR REPLACE FUNCTION public._trip_camp_checklist_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF (CASE WHEN TG_OP='DELETE' THEN OLD.step_key ELSE NEW.step_key END) IN ('camp_prep','camp_extras')
    AND coalesce(current_setting('app.camp_prep',true),'')<>'on' AND NOT public._is_admin_caller() AND current_user<>'service_role' THEN
  RAISE EXCEPTION 'Preparación del camp solo mediante el circuito validado' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_trip_camp_checklist_guard ON public.reservation_checklist_data;
CREATE TRIGGER trg_trip_camp_checklist_guard BEFORE INSERT OR UPDATE OR DELETE ON public.reservation_checklist_data FOR EACH ROW EXECUTE FUNCTION public._trip_camp_checklist_guard();

CREATE OR REPLACE FUNCTION public._trip_assisted_addons_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=CASE WHEN TG_OP='DELETE' THEN OLD.reservation_id ELSE NEW.reservation_id END)
    AND NOT public._is_admin_caller() AND current_user<>'service_role' THEN
  RAISE EXCEPTION 'Extras de reservas asistidas solo por administración' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_trip_assisted_addons_guard ON public.reservation_addons;
CREATE TRIGGER trg_trip_assisted_addons_guard BEFORE INSERT OR UPDATE OR DELETE ON public.reservation_addons FOR EACH ROW EXECUTE FUNCTION public._trip_assisted_addons_guard();

-- Activar un extra opcional exige precio de venta positivo (solo al pasar a activo; el histórico queda intacto).
CREATE OR REPLACE FUNCTION public._event_addon_activation_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.activo AND NEW.tipo='opcional' AND coalesce(NEW.precio,0)<=0
    AND (TG_OP='INSERT' OR NOT OLD.activo OR OLD.precio IS DISTINCT FROM NEW.precio) THEN
  RAISE EXCEPTION 'Para activar un extra cargá un precio de venta mayor a cero';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_event_addon_activation_guard ON public.event_addons;
CREATE TRIGGER trg_event_addon_activation_guard BEFORE INSERT OR UPDATE ON public.event_addons FOR EACH ROW EXECUTE FUNCTION public._event_addon_activation_guard();
