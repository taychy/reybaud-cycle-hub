-- "Preparar mi camp" y solicitudes de extras para reservas de venta asistida.
-- Alcance: solo los viajes listados en trip_camp_prep_events (San Luis Full y Mini enero 2027).
-- Una solicitud NO genera cargo. La obligación solo nace con admin_charge_trip_camp_extra, que queda
-- deshabilitada por viaje (financial_confirmation_enabled=false) hasta verificar el cobro de punta a punta.
-- Probado con tests/sql/trip_camp_prep_pglite.mjs (fixtures descartables).

CREATE TABLE IF NOT EXISTS public.trip_camp_prep_events(
 event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
 extra_night_date date,
 financial_confirmation_enabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.trip_camp_extra_rules(
 addon_id uuid PRIMARY KEY REFERENCES public.event_addons(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('servicio','transporte','noche','comida')),
 meal_slot text CHECK (meal_slot IN ('almuerzo','cena')),
 per_date boolean NOT NULL DEFAULT false,
 fixed_date date,
 stock_key text,
 stock_total integer CHECK (stock_total >= 0),
 nota text,
 CHECK ((kind='comida') = (meal_slot IS NOT NULL)),
 CHECK (NOT per_date OR (kind='comida' AND fixed_date IS NULL)));
CREATE TABLE IF NOT EXISTS public.trip_camp_extra_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reservation_id uuid NOT NULL REFERENCES public.event_reservations(id) ON DELETE RESTRICT,
 event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE RESTRICT,
 addon_id uuid NOT NULL REFERENCES public.event_addons(id) ON DELETE RESTRICT,
 alumno_id uuid,
 addon_nombre text NOT NULL,
 meal_slot text,
 service_date date,
 cantidad integer NOT NULL CHECK (cantidad BETWEEN 1 AND 20),
 unit_price numeric NOT NULL CHECK (unit_price > 0),
 currency text NOT NULL,
 status text NOT NULL DEFAULT 'solicitada' CHECK (status IN ('solicitada','confirmada','rechazada','retirada','cargada')),
 requested_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 decided_by uuid, decided_at timestamptz, decision_note text,
 charged_by uuid, charged_at timestamptz, reservation_addon_id uuid);
CREATE UNIQUE INDEX IF NOT EXISTS trip_camp_req_plain_uidx ON public.trip_camp_extra_requests(reservation_id, addon_id)
 WHERE service_date IS NULL AND status IN ('solicitada','confirmada','cargada');
CREATE UNIQUE INDEX IF NOT EXISTS trip_camp_req_dated_uidx ON public.trip_camp_extra_requests(reservation_id, addon_id, service_date)
 WHERE service_date IS NOT NULL AND status IN ('solicitada','confirmada','cargada');
CREATE UNIQUE INDEX IF NOT EXISTS trip_camp_req_meal_uidx ON public.trip_camp_extra_requests(reservation_id, meal_slot, service_date)
 WHERE meal_slot IS NOT NULL AND service_date IS NOT NULL AND status IN ('solicitada','confirmada','cargada');
CREATE INDEX IF NOT EXISTS trip_camp_req_event_idx ON public.trip_camp_extra_requests(event_id, status);
CREATE INDEX IF NOT EXISTS trip_camp_req_addon_idx ON public.trip_camp_extra_requests(addon_id);
CREATE TABLE IF NOT EXISTS public.trip_camp_extra_request_log(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 request_id uuid NOT NULL REFERENCES public.trip_camp_extra_requests(id) ON DELETE RESTRICT,
 action text NOT NULL, actor uuid, note text, snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS trip_camp_req_log_request_idx ON public.trip_camp_extra_request_log(request_id);

-- Sin escritura directa para nadie del lado cliente: todo cambio pasa por las funciones de abajo.
REVOKE ALL ON public.trip_camp_prep_events, public.trip_camp_extra_rules, public.trip_camp_extra_requests, public.trip_camp_extra_request_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trip_camp_prep_events, public.trip_camp_extra_rules, public.trip_camp_extra_requests, public.trip_camp_extra_request_log TO authenticated;
GRANT ALL ON public.trip_camp_prep_events, public.trip_camp_extra_rules, public.trip_camp_extra_requests, public.trip_camp_extra_request_log TO service_role;
ALTER TABLE public.trip_camp_prep_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_camp_extra_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_camp_extra_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_camp_extra_request_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public._trip_camp_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) $$;
-- Llamador interno: clave de servicio verificada o sesión directa de base sin identidad web.
-- No usa current_user (dentro de SECURITY DEFINER es el dueño de la función y no distingue a nadie).
CREATE OR REPLACE FUNCTION public._trip_camp_internal() RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT coalesce(auth.role(),'')='service_role'
     OR (auth.uid() IS NULL AND coalesce(auth.role(),'')='' AND session_user::text <> 'authenticator') $$;
REVOKE ALL ON FUNCTION public._trip_camp_admin(), public._trip_camp_internal() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._trip_camp_admin(), public._trip_camp_internal() TO authenticated, service_role;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['trip_camp_prep_events','trip_camp_extra_rules','trip_camp_extra_requests','trip_camp_extra_request_log'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t||'_admin_read', t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public._trip_camp_admin())', t||'_admin_read', t);
 END LOOP; END $$;

-- Acceso estricto por reserva: titular con sesión (ficha canónica) o administración solo lectura.
-- Nunca por email declarado, nombre, enlace grupal ni identificadores enviados por el cliente.
CREATE OR REPLACE FUNCTION public._trip_camp_prep_res(p_reservation_id uuid, p_write boolean)
RETURNS public.event_reservations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; scoped boolean; owner boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_write THEN SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 ELSE SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id; END IF;
 scoped := FOUND AND r.created_by='public_assisted'
   AND EXISTS(SELECT 1 FROM public.trip_camp_prep_events s WHERE s.event_id=r.event_id)
   AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id);
 owner := coalesce(scoped AND r.alumno_id IS NOT NULL AND r.alumno_id=public.current_alumno_id() AND public.student_portal_data_allowed(),false);
 IF NOT owner AND NOT coalesce(scoped AND NOT p_write AND public._trip_camp_admin(),false) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_write AND (r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','expirada','rechazada')) THEN RAISE EXCEPTION 'La reserva está cancelada o vencida: no admite cambios'; END IF;
 RETURN r;
END $$;

-- Cupo restante de un extra (compartido entre viajes cuando las reglas comparten stock_key). NULL = sin tope.
CREATE OR REPLACE FUNCTION public._trip_camp_extra_remaining(p_addon_id uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE ru public.trip_camp_extra_rules; total int; used int;
BEGIN
 SELECT * INTO ru FROM public.trip_camp_extra_rules WHERE addon_id=p_addon_id;
 IF NOT FOUND THEN RETURN 0; END IF;
 IF ru.stock_key IS NOT NULL THEN SELECT min(stock_total) INTO total FROM public.trip_camp_extra_rules WHERE stock_key=ru.stock_key;
 ELSE total := coalesce(ru.stock_total,(SELECT stock_total FROM public.event_addons WHERE id=p_addon_id)); END IF;
 IF total IS NULL THEN RETURN NULL; END IF;
 SELECT coalesce(sum(q.cantidad),0) INTO used FROM public.trip_camp_extra_requests q
  JOIN public.event_reservations x ON x.id=q.reservation_id
  WHERE q.status IN ('solicitada','confirmada','cargada') AND x.cancelled_at IS NULL AND x.reservation_status NOT IN ('cancelada','expirada','rechazada')
    AND q.addon_id IN (SELECT o.addon_id FROM public.trip_camp_extra_rules o WHERE o.addon_id=p_addon_id OR (ru.stock_key IS NOT NULL AND o.stock_key=ru.stock_key));
 RETURN greatest(total-used,0);
END $$;

-- incluido / disponible / agotado / NULL (no aplica al paquete, sin regla, inactivo o sin precio: no se ofrece).
CREATE OR REPLACE FUNCTION public._trip_camp_extra_state(r public.event_reservations, a public.event_addons)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE ru public.trip_camp_extra_rules; pc boolean;
BEGIN
 IF a.event_id IS DISTINCT FROM r.event_id THEN RETURN NULL; END IF;
 IF cardinality(coalesce(a.aplica_a_paquetes,'{}'))>0 AND (r.package_id IS NULL OR NOT (r.package_id = ANY(a.aplica_a_paquetes))) THEN RETURN NULL; END IF;
 SELECT * INTO ru FROM public.trip_camp_extra_rules WHERE addon_id=a.id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT coalesce(incluye_gastronomia,false) INTO pc FROM public.event_packages WHERE id=r.package_id;
 IF ru.kind='comida' AND coalesce(pc,false) THEN RETURN 'incluido'; END IF;
 IF a.tipo<>'opcional' OR NOT a.activo OR coalesce(a.precio,0)<=0 THEN RETURN NULL; END IF;
 IF public._trip_camp_extra_remaining(a.id)=0 THEN RETURN 'agotado'; END IF;
 RETURN 'disponible';
END $$;

CREATE OR REPLACE FUNCTION public.get_my_trip_camp_prep(p_reservation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; s public.trip_camp_prep_events; e record;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,false);
 SELECT * INTO s FROM public.trip_camp_prep_events WHERE event_id=r.event_id;
 SELECT date AS d0, end_date AS d1 INTO e FROM public.events WHERE id=r.event_id;
 RETURN jsonb_build_object('reservation_id',r.id,'event_id',r.event_id,
  'editable', r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','expirada','rechazada') AND coalesce(r.alumno_id=public.current_alumno_id(),false),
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

CREATE OR REPLACE FUNCTION public.save_my_trip_camp_prep(p_reservation_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; night date; k text; clean jsonb;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,true);
 SELECT extra_night_date INTO night FROM public.trip_camp_prep_events WHERE event_id=r.event_id;
 IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' THEN RAISE EXCEPTION 'Datos inválidos'; END IF;
 FOR k IN SELECT jsonb_object_keys(p_data) LOOP
  IF k NOT IN ('jersey','peloton','dieta','alergias','emergencia_nombre','emergencia_telefono','bici_transporte_interes','habitacion_preferencia','noche_extra_interes') THEN RAISE EXCEPTION 'Campo no permitido: %',k; END IF;
 END LOOP;
 IF p_data ? 'jersey' AND p_data->>'jersey' NOT IN ('XS','S','M','L','XL','XXL','3XL') THEN RAISE EXCEPTION 'Talle inválido'; END IF;
 IF p_data ? 'peloton' AND p_data->>'peloton' NOT IN ('G1','G2','G3','G4','no_se') THEN RAISE EXCEPTION 'Pelotón inválido'; END IF;
 IF p_data ? 'noche_extra_interes' AND night IS NULL THEN RAISE EXCEPTION 'Noche extra no disponible para este camp'; END IF;
 FOR k IN SELECT unnest(ARRAY['jersey','peloton','dieta','alergias','emergencia_nombre','emergencia_telefono','habitacion_preferencia']) LOOP
  IF p_data ? k AND jsonb_typeof(p_data->k)<>'string' THEN RAISE EXCEPTION 'Valor inválido'; END IF;
  IF length(coalesce(p_data->>k,''))>300 THEN RAISE EXCEPTION 'Texto demasiado largo'; END IF;
 END LOOP;
 FOR k IN SELECT unnest(ARRAY['bici_transporte_interes','noche_extra_interes']) LOOP
  IF p_data ? k AND jsonb_typeof(p_data->k)<>'boolean' THEN RAISE EXCEPTION 'Valor inválido'; END IF;
 END LOOP;
 SELECT jsonb_object_agg(key, CASE WHEN jsonb_typeof(value)='string' THEN to_jsonb(btrim(value#>>'{}')) ELSE value END) INTO clean FROM jsonb_each(p_data);
 clean := coalesce(clean,'{}');
 PERFORM set_config('app.camp_prep','on',true);
 INSERT INTO public.reservation_checklist_data(reservation_id,alumno_id,step_key,data,completed)
 VALUES (r.id,r.alumno_id,'camp_prep',clean,clean ? 'jersey' AND clean ? 'peloton' AND clean ? 'emergencia_telefono')
 ON CONFLICT (reservation_id,step_key) DO UPDATE SET data=EXCLUDED.data, completed=EXCLUDED.completed, alumno_id=EXCLUDED.alumno_id;
 PERFORM set_config('app.camp_prep','',true);
 RETURN public.get_my_trip_camp_prep(r.id);
END $$;

-- Solicitud de un extra con precio registrado. No suma saldo, no toca cuotas ni escribe reservation_addons.
CREATE OR REPLACE FUNCTION public.request_my_trip_camp_extra(p_reservation_id uuid, p_addon_id uuid, p_cantidad integer, p_expected_price numeric, p_service_date date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; a public.event_addons; ru public.trip_camp_extra_rules; st text; d date; e record; rem int; other text;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,true);
 SELECT * INTO a FROM public.event_addons WHERE id=p_addon_id AND event_id=r.event_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Extra no disponible para tu reserva'; END IF;
 SELECT * INTO ru FROM public.trip_camp_extra_rules WHERE addon_id=a.id;
 st := public._trip_camp_extra_state(r,a);
 IF st IS NULL THEN RAISE EXCEPTION 'Extra no disponible para tu reserva'; END IF;
 IF st='incluido' THEN RAISE EXCEPTION 'Ya está incluido en tu paquete'; END IF;
 IF ru.per_date THEN
  SELECT date AS d0, end_date AS d1 INTO e FROM public.events WHERE id=r.event_id;
  IF p_service_date IS NULL THEN RAISE EXCEPTION 'Elegí la fecha del servicio'; END IF;
  IF e.d0 IS NULL OR e.d1 IS NULL OR p_service_date < e.d0 OR p_service_date > e.d1 THEN RAISE EXCEPTION 'La fecha está fuera de tu camp'; END IF;
  d := p_service_date;
 ELSE
  IF p_service_date IS NOT NULL AND p_service_date IS DISTINCT FROM ru.fixed_date THEN RAISE EXCEPTION 'Este extra no admite elegir fecha'; END IF;
  d := ru.fixed_date;
 END IF;
 IF p_cantidad IS NULL OR p_cantidad<1 OR p_cantidad > (CASE WHEN ru.per_date THEN 1 ELSE coalesce(a.max_por_participante,1) END) THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
 -- Reintento del mismo pedido: no duplica.
 IF EXISTS(SELECT 1 FROM public.trip_camp_extra_requests q WHERE q.reservation_id=r.id AND q.addon_id=a.id AND q.service_date IS NOT DISTINCT FROM d AND q.status IN ('solicitada','confirmada','cargada')) THEN
  RETURN public.get_my_trip_camp_prep(r.id);
 END IF;
 IF ru.meal_slot IS NOT NULL AND d IS NOT NULL THEN
  SELECT q.addon_nombre INTO other FROM public.trip_camp_extra_requests q WHERE q.reservation_id=r.id AND q.meal_slot=ru.meal_slot AND q.service_date=d AND q.status IN ('solicitada','confirmada','cargada') LIMIT 1;
  IF other IS NOT NULL THEN RAISE EXCEPTION 'Ya tenés % para esa fecha (%): no se duplica', CASE ru.meal_slot WHEN 'cena' THEN 'una cena' ELSE 'un almuerzo' END, other; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.reservation_addons WHERE reservation_id=r.id AND addon_id=a.id) AND NOT ru.per_date THEN RAISE EXCEPTION 'Ya figura en tu reserva'; END IF;
 IF p_expected_price IS DISTINCT FROM a.precio THEN RAISE EXCEPTION 'El precio cambió; actualizá la página'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('trip_camp_stock:'||coalesce(ru.stock_key,a.id::text),0));
 rem := public._trip_camp_extra_remaining(a.id);
 IF rem IS NOT NULL AND p_cantidad > rem THEN RAISE EXCEPTION 'Sin cupo para este extra'; END IF;
 INSERT INTO public.trip_camp_extra_requests(reservation_id,event_id,addon_id,alumno_id,addon_nombre,meal_slot,service_date,cantidad,unit_price,currency,requested_by)
 VALUES (r.id,r.event_id,a.id,r.alumno_id,a.nombre,ru.meal_slot,d,p_cantidad,a.precio,a.currency,auth.uid());
 INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,snapshot)
 SELECT q.id,'solicitar',auth.uid(),to_jsonb(q) FROM public.trip_camp_extra_requests q WHERE q.reservation_id=r.id AND q.addon_id=a.id AND q.service_date IS NOT DISTINCT FROM d AND q.status='solicitada';
 RETURN public.get_my_trip_camp_prep(r.id);
END $$;

-- El titular puede retirar solo lo que administración todavía no resolvió, y solo de su propia reserva.
CREATE OR REPLACE FUNCTION public.withdraw_my_trip_camp_extra(p_reservation_id uuid, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_reservations; q public.trip_camp_extra_requests;
BEGIN
 r := public._trip_camp_prep_res(p_reservation_id,true);
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id AND reservation_id=r.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido no disponible'; END IF;
 IF q.status='retirada' THEN RETURN public.get_my_trip_camp_prep(r.id); END IF;
 IF q.status<>'solicitada' THEN RAISE EXCEPTION 'Administración ya resolvió este pedido: escribinos para cambiarlo'; END IF;
 UPDATE public.trip_camp_extra_requests SET status='retirada' WHERE id=q.id RETURNING * INTO q;
 INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,snapshot) VALUES (q.id,'retirar',auth.uid(),to_jsonb(q));
 RETURN public.get_my_trip_camp_prep(r.id);
END $$;

-- Administración: resumen por participante del viaje.
CREATE OR REPLACE FUNCTION public.admin_list_trip_camp_extras(p_event_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.trip_camp_prep_events;
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.trip_camp_prep_events WHERE event_id=p_event_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Este viaje no usa la preparación del camp'; END IF;
 RETURN jsonb_build_object('event_id',p_event_id,'financial_enabled',s.financial_confirmation_enabled,
  'participants', coalesce((SELECT jsonb_agg(jsonb_build_object('reservation_id',r.id,
     'nombre',coalesce(nullif(btrim(coalesce(al.nombre,'')||' '||coalesce(al.apellido,'')),''),nullif(btrim(coalesce(r.external_first_name,'')||' '||coalesce(r.external_last_name,'')),''),'Participante'),
     'paquete',coalesce(p.nombre,r.package_nombre_snapshot),'incluye_gastronomia',coalesce(p.incluye_gastronomia,false),
     'status',r.reservation_status,'activa', r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','expirada','rechazada'),
     'prep',coalesce((SELECT c.data FROM public.reservation_checklist_data c WHERE c.reservation_id=r.id AND c.step_key='camp_prep'),'{}'),
     'requests',coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'addon_id',q.addon_id,'nombre',q.addon_nombre,'meal_slot',q.meal_slot,'service_date',q.service_date,
        'cantidad',q.cantidad,'unit_price',q.unit_price,'currency',q.currency,'status',q.status,'decision_note',q.decision_note,'created_at',q.created_at,
        'precio_vigente',(SELECT a.precio FROM public.event_addons a WHERE a.id=q.addon_id)) ORDER BY q.created_at,q.id)
        FROM public.trip_camp_extra_requests q WHERE q.reservation_id=r.id AND q.status<>'retirada'),'[]')) ORDER BY r.created_at,r.id)
   FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id
   LEFT JOIN public.alumnos al ON al.id=r.alumno_id LEFT JOIN public.event_packages p ON p.id=r.package_id
   WHERE r.event_id=p_event_id AND r.created_by='public_assisted'),'[]'));
END $$;

-- Administración confirma disponibilidad y precio registrado, o rechaza. No genera cargo.
CREATE OR REPLACE FUNCTION public.admin_decide_trip_camp_extra(p_request_id uuid, p_action text, p_note text DEFAULT NULL, p_service_date date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.trip_camp_extra_requests; r public.event_reservations; a public.event_addons; e record; note text := nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido inexistente'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=q.reservation_id FOR UPDATE;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.trip_camp_prep_events s WHERE s.event_id=q.event_id) THEN RAISE EXCEPTION 'Este viaje no usa la preparación del camp'; END IF;
 IF p_action='confirmar' THEN
  IF q.status='confirmada' THEN RETURN to_jsonb(q); END IF;
  IF q.status<>'solicitada' THEN RAISE EXCEPTION 'El pedido ya no está pendiente'; END IF;
  IF r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','expirada','rechazada') THEN RAISE EXCEPTION 'La reserva está cancelada o vencida'; END IF;
  SELECT * INTO a FROM public.event_addons WHERE id=q.addon_id;
  IF NOT a.activo OR a.precio IS DISTINCT FROM q.unit_price OR a.currency IS DISTINCT FROM q.currency THEN RAISE EXCEPTION 'El extra ya no está vigente al precio registrado: rechazá el pedido y pedí uno nuevo'; END IF;
  IF q.meal_slot IS NOT NULL AND q.service_date IS NULL THEN
   SELECT date AS d0, end_date AS d1 INTO e FROM public.events WHERE id=q.event_id;
   IF p_service_date IS NULL THEN RAISE EXCEPTION 'Indicá la fecha del servicio para confirmar esta comida'; END IF;
   IF e.d0 IS NULL OR e.d1 IS NULL OR p_service_date < e.d0 OR p_service_date > e.d1 THEN RAISE EXCEPTION 'La fecha está fuera del camp'; END IF;
   IF EXISTS(SELECT 1 FROM public.trip_camp_extra_requests o WHERE o.reservation_id=q.reservation_id AND o.id<>q.id AND o.meal_slot=q.meal_slot AND o.service_date=p_service_date AND o.status IN ('solicitada','confirmada','cargada')) THEN
    RAISE EXCEPTION 'El participante ya tiene esa comida pedida para la misma fecha: no se duplica'; END IF;
   q.service_date := p_service_date;
  ELSIF p_service_date IS NOT NULL AND p_service_date IS DISTINCT FROM q.service_date THEN RAISE EXCEPTION 'La fecha del pedido no se puede cambiar';
  END IF;
  UPDATE public.trip_camp_extra_requests SET status='confirmada', service_date=q.service_date, decided_by=auth.uid(), decided_at=now(), decision_note=note WHERE id=q.id RETURNING * INTO q;
 ELSIF p_action='rechazar' THEN
  IF q.status='rechazada' THEN RETURN to_jsonb(q); END IF;
  IF q.status NOT IN ('solicitada','confirmada') THEN RAISE EXCEPTION 'El pedido ya no se puede rechazar'; END IF;
  IF note IS NULL OR length(note)<5 THEN RAISE EXCEPTION 'Escribí el motivo del rechazo'; END IF;
  UPDATE public.trip_camp_extra_requests SET status='rechazada', decided_by=auth.uid(), decided_at=now(), decision_note=note WHERE id=q.id RETURNING * INTO q;
 ELSE RAISE EXCEPTION 'Acción inválida';
 END IF;
 INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,note,snapshot) VALUES (q.id,p_action,auth.uid(),note,to_jsonb(q));
 RETURN to_jsonb(q);
END $$;

-- Única vía que genera obligación: acción explícita de administración sobre un pedido ya confirmado.
-- Usa el mecanismo existente (reservation_addons + recálculo de total); no toca cuotas, pagos ni facturas.
-- Deshabilitada por viaje hasta verificar el cobro del extra de punta a punta.
CREATE OR REPLACE FUNCTION public.admin_charge_trip_camp_extra(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.trip_camp_extra_requests; r public.event_reservations; a public.event_addons; ra public.reservation_addons; rid uuid; has_row boolean;
BEGIN
 IF NOT public._trip_camp_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido inexistente'; END IF;
 IF NOT coalesce((SELECT s.financial_confirmation_enabled FROM public.trip_camp_prep_events s WHERE s.event_id=q.event_id),false) THEN
  RAISE EXCEPTION 'La confirmación financiera de extras está deshabilitada para este viaje'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=q.reservation_id FOR UPDATE;
 SELECT * INTO q FROM public.trip_camp_extra_requests WHERE id=p_request_id FOR UPDATE;
 IF q.status='cargada' THEN RETURN to_jsonb(q); END IF;
 IF q.status<>'confirmada' THEN RAISE EXCEPTION 'Primero confirmá disponibilidad y precio del pedido'; END IF;
 IF r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','expirada','rechazada') THEN RAISE EXCEPTION 'La reserva está cancelada o vencida'; END IF;
 SELECT * INTO a FROM public.event_addons WHERE id=q.addon_id;
 IF a.precio IS DISTINCT FROM q.unit_price OR a.currency IS DISTINCT FROM q.currency THEN RAISE EXCEPTION 'El precio vigente no coincide con el registrado'; END IF;
 SELECT * INTO ra FROM public.reservation_addons WHERE reservation_id=q.reservation_id AND addon_id=q.addon_id FOR UPDATE;
 has_row := FOUND;
 PERFORM set_config('app.camp_prep','charge',true);
 IF has_row THEN
  IF ra.precio_unitario IS DISTINCT FROM q.unit_price THEN RAISE EXCEPTION 'Ya existe este extra en la reserva con otro precio'; END IF;
  UPDATE public.reservation_addons SET cantidad=cantidad+q.cantidad WHERE id=ra.id RETURNING id INTO rid;
 ELSE
  INSERT INTO public.reservation_addons(reservation_id,addon_id,cantidad,precio_unitario,currency,notas,added_by)
  VALUES (q.reservation_id,q.addon_id,q.cantidad,q.unit_price,q.currency,'Extra confirmado desde Preparar mi camp',auth.uid()) RETURNING id INTO rid;
 END IF;
 PERFORM set_config('app.camp_prep','',true);
 UPDATE public.trip_camp_extra_requests SET status='cargada', charged_by=auth.uid(), charged_at=now(), reservation_addon_id=rid WHERE id=q.id RETURNING * INTO q;
 INSERT INTO public.trip_camp_extra_request_log(request_id,action,actor,snapshot) VALUES (q.id,'cargar',auth.uid(),to_jsonb(q));
 RETURN to_jsonb(q);
END $$;

REVOKE ALL ON FUNCTION public._trip_camp_prep_res(uuid,boolean), public._trip_camp_extra_remaining(uuid), public._trip_camp_extra_state(public.event_reservations, public.event_addons) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_trip_camp_prep(uuid), public.save_my_trip_camp_prep(uuid,jsonb), public.request_my_trip_camp_extra(uuid,uuid,integer,numeric,date),
 public.withdraw_my_trip_camp_extra(uuid,uuid), public.admin_list_trip_camp_extras(uuid), public.admin_decide_trip_camp_extra(uuid,text,text,date), public.admin_charge_trip_camp_extra(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_trip_camp_prep(uuid), public.save_my_trip_camp_prep(uuid,jsonb), public.request_my_trip_camp_extra(uuid,uuid,integer,numeric,date),
 public.withdraw_my_trip_camp_extra(uuid,uuid), public.admin_list_trip_camp_extras(uuid), public.admin_decide_trip_camp_extra(uuid,text,text,date), public.admin_charge_trip_camp_extra(uuid) TO authenticated, service_role;

-- Guardas sobre tablas compartidas, limitadas a reservas de los viajes con preparación del camp.
-- Miran la fila anterior Y la nueva: un UPDATE no puede mover una fila hacia o desde una reserva ajena.
CREATE OR REPLACE FUNCTION public._trip_camp_checklist_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE touches boolean; moved boolean;
BEGIN
 IF coalesce(current_setting('app.camp_prep',true),'')='on' OR public._trip_camp_internal() THEN
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
 END IF;
 touches := (TG_OP<>'INSERT' AND OLD.step_key='camp_prep') OR (TG_OP<>'DELETE' AND NEW.step_key='camp_prep');
 moved := TG_OP='UPDATE' AND (NEW.reservation_id IS DISTINCT FROM OLD.reservation_id OR NEW.alumno_id IS DISTINCT FROM OLD.alumno_id);
 IF (touches OR moved) AND EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_camp_prep_events s ON s.event_id=r.event_id
   WHERE r.id IN (CASE WHEN TG_OP<>'INSERT' THEN OLD.reservation_id END, CASE WHEN TG_OP<>'DELETE' THEN NEW.reservation_id END)) THEN
  RAISE EXCEPTION 'La preparación del camp solo se guarda por el circuito validado' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_trip_camp_checklist_guard ON public.reservation_checklist_data;
CREATE TRIGGER trg_trip_camp_checklist_guard BEFORE INSERT OR UPDATE OR DELETE ON public.reservation_checklist_data FOR EACH ROW EXECUTE FUNCTION public._trip_camp_checklist_guard();

-- Extras contratados de estas reservas: solo por la confirmación explícita (o proceso interno).
CREATE OR REPLACE FUNCTION public._trip_camp_addons_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF coalesce(current_setting('app.camp_prep',true),'')<>'charge' AND NOT public._trip_camp_internal() AND EXISTS(
   SELECT 1 FROM public.event_reservations r JOIN public.trip_camp_prep_events s ON s.event_id=r.event_id
   JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id
   WHERE r.id IN (CASE WHEN TG_OP<>'INSERT' THEN OLD.reservation_id END, CASE WHEN TG_OP<>'DELETE' THEN NEW.reservation_id END)) THEN
  RAISE EXCEPTION 'Los extras de esta reserva se gestionan desde las solicitudes de Preparar mi camp' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_trip_camp_addons_guard ON public.reservation_addons;
CREATE TRIGGER trg_trip_camp_addons_guard BEFORE INSERT OR UPDATE OR DELETE ON public.reservation_addons FOR EACH ROW EXECUTE FUNCTION public._trip_camp_addons_guard();

-- En estos viajes, activar un extra opcional exige precio de venta positivo.
CREATE OR REPLACE FUNCTION public._trip_camp_addon_activation_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.activo AND NEW.tipo='opcional' AND coalesce(NEW.precio,0)<=0 AND EXISTS(SELECT 1 FROM public.trip_camp_prep_events s WHERE s.event_id=NEW.event_id) THEN
  RAISE EXCEPTION 'Para activar un extra cargá un precio de venta mayor a cero';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_trip_camp_addon_activation_guard ON public.event_addons;
CREATE TRIGGER trg_trip_camp_addon_activation_guard BEFORE INSERT OR UPDATE ON public.event_addons FOR EACH ROW EXECUTE FUNCTION public._trip_camp_addon_activation_guard();
REVOKE ALL ON FUNCTION public._trip_camp_checklist_guard(), public._trip_camp_addons_guard(), public._trip_camp_addon_activation_guard() FROM PUBLIC, anon, authenticated;

-- Alcance inicial: San Luis Full (noche previa 17/01 como consulta) y Mini. Sin cambios de precios ni activaciones.
INSERT INTO public.trip_camp_prep_events(event_id, extra_night_date)
SELECT e.id, v.night FROM (VALUES ('408a8eb8-fb62-4a50-ad6d-040bd5716797'::uuid, DATE '2027-01-17'), ('5380df24-6bbf-4d25-81cd-a1ab2b41bd94'::uuid, NULL::date)) v(id, night)
JOIN public.events e ON e.id=v.id ON CONFLICT (event_id) DO NOTHING;

INSERT INTO public.trip_camp_extra_rules(addon_id, kind, meal_slot, per_date, fixed_date, stock_key, nota)
SELECT a.id, v.kind, v.slot, v.per_date, CASE WHEN v.kind='noche' THEN s.extra_night_date END, v.stock_key, v.nota
FROM (VALUES
 ('Masaje 40 minutos','servicio',NULL,false,'san_luis_ene27_masaje_40','Sujeto a reserva previa y disponibilidad.'),
 ('Masaje 50 minutos','servicio',NULL,false,'san_luis_ene27_masaje_50','Sujeto a reserva previa y disponibilidad.'),
 ('Traslado de Bicicleta','transporte',NULL,false,'san_luis_ene27_traslado_bici',NULL),
 ('Noche extra Hab. Individual','noche',NULL,false,NULL,'Sin desayuno. Sujeta a confirmación de fecha, tarifa y disponibilidad.'),
 ('Noche extra Hab. Doble','noche',NULL,false,NULL,'Sin desayuno. Sujeta a confirmación de fecha, tarifa, disponibilidad y compañero.'),
 ('Almuerzo regular','comida','almuerzo',true,NULL,'Un almuerzo por fecha.'),
 ('Cena regular','comida','cena',true,NULL,'Una cena por fecha; no se suma a la cena de bienvenida o de cierre del mismo día.'),
 ('Cena de Bienvenida','comida','cena',false,NULL,'Fecha a confirmar por administración.'),
 ('Cena de Cierre','comida','cena',false,NULL,'Fecha a confirmar por administración.')
) v(nombre, kind, slot, per_date, stock_key, nota)
JOIN public.event_addons a ON a.nombre=v.nombre
JOIN public.trip_camp_prep_events s ON s.event_id=a.event_id
ON CONFLICT (addon_id) DO NOTHING;