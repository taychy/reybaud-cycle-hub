-- Opt-in only. No reservation, installment, payment, email or accounting creation.
CREATE TABLE public.event_contact_private_costs (
  event_id uuid PRIMARY KEY REFERENCES public.events(id),
  known_costs jsonb NOT NULL,
  notes text NOT NULL DEFAULT ''
);
GRANT SELECT ON public.event_contact_private_costs TO authenticated;
GRANT ALL ON public.event_contact_private_costs TO service_role;
ALTER TABLE public.event_contact_private_costs ENABLE ROW LEVEL SECURITY;
CREATE POLICY contact_costs_admin_read ON public.event_contact_private_costs
FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_super_admin(auth.uid()));

CREATE FUNCTION public._contact_event_block_native() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.events WHERE id = NEW.event_id AND metadata->>'booking_mode' = 'contact_only') THEN
    RAISE EXCEPTION 'Este evento recibe solicitudes de contacto: reservas financieras, alojamiento y cobros no habilitados';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._contact_event_block_native() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER contact_only_no_reservation BEFORE INSERT OR UPDATE ON public.event_reservations
FOR EACH ROW EXECUTE FUNCTION public._contact_event_block_native();
CREATE TRIGGER contact_only_no_rooms BEFORE INSERT OR UPDATE ON public.event_rooms
FOR EACH ROW EXECUTE FUNCTION public._contact_event_block_native();
CREATE TRIGGER contact_only_no_addons BEFORE INSERT OR UPDATE ON public.event_addons
FOR EACH ROW EXECUTE FUNCTION public._contact_event_block_native();
CREATE TRIGGER contact_only_no_payment_plans BEFORE INSERT OR UPDATE ON public.event_package_payment_plans
FOR EACH ROW EXECUTE FUNCTION public._contact_event_block_native();

CREATE FUNCTION public._contact_request_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_pkg public.event_packages%ROWTYPE;
BEGIN
  IF EXISTS (SELECT 1 FROM public.events WHERE id = NEW.event_id AND metadata->>'booking_mode' = 'contact_only') THEN
    SELECT * INTO v_pkg FROM public.event_packages WHERE id = NEW.package_id AND event_id = NEW.event_id;
    IF NOT FOUND OR NOT v_pkg.sin_alojamiento OR NEW.people_count <> 1
      OR jsonb_array_length(NEW.attendees) <> 1 OR NEW.extra_night_interest OR NEW.hotel_validated
      OR NEW.status NOT IN ('recibida','en_revision','rechazada') OR NEW.approved_unit_price IS NOT NULL
      OR NOT NEW.contact_consent OR NOT NEW.final_conditions_accepted THEN
      RAISE EXCEPTION 'Solicitud de jornada inválida; sin alojamiento, pago ni confirmación automática';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW.estimated_unit_price <> v_pkg.precio OR NEW.estimated_total <> v_pkg.precio OR NEW.currency <> v_pkg.currency THEN
        RAISE EXCEPTION 'Precio de solicitud inválido';
      END IF;
    ELSE
      IF ROW(NEW.event_id,NEW.package_id,NEW.requester_user_id,NEW.requester_alumno_id,NEW.email,NEW.phone,NEW.attendees,NEW.estimated_unit_price,NEW.estimated_total,NEW.currency)
        IS DISTINCT FROM ROW(OLD.event_id,OLD.package_id,OLD.requester_user_id,OLD.requester_alumno_id,OLD.email,OLD.phone,OLD.attendees,OLD.estimated_unit_price,OLD.estimated_total,OLD.currency) THEN
        RAISE EXCEPTION 'Identidad e importe originales no editables';
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM public.events WHERE id = OLD.event_id AND metadata->>'booking_mode' = 'contact_only') THEN
    RAISE EXCEPTION 'No se puede trasladar esta solicitud a otro evento';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._contact_request_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER contact_request_guard BEFORE INSERT OR UPDATE ON public.event_enrollment_requests
FOR EACH ROW EXECUTE FUNCTION public._contact_request_guard();

CREATE FUNCTION public.get_contact_event_offer(p_event_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.events%ROWTYPE; p public.event_packages%ROWTYPE; admin_ok boolean;
BEGIN
  admin_ok := coalesce(public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_super_admin(auth.uid()),false);
  SELECT * INTO e FROM public.events WHERE id = p_event_id AND metadata->>'booking_mode' = 'contact_only';
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT admin_ok AND NOT (e.is_active AND e.show_public AND e.estado_publicacion = 'publicado') THEN RETURN NULL; END IF;
  IF (SELECT count(*) FROM public.event_packages WHERE event_id=e.id) <> 1 THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.event_packages WHERE event_id=e.id AND activo AND sin_alojamiento;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('event_id',e.id,'title',e.title,'date',e.date,'location',e.location,
    'image_url',e.image_url,'description',e.description,'includes',e.incluye,
    'distance_km',e.metadata->'distance_km','elevation_m',e.metadata->'elevation_m',
    'package_id',p.id,'package_name',p.nombre,'price',p.precio,'currency',p.currency,
    'can_submit',e.is_active AND e.show_public AND e.estado_publicacion='publicado'
      AND e.metadata->'contact_booking'->>'enabled'='true', 'draft',e.estado_publicacion='borrador');
END $$;
REVOKE ALL ON FUNCTION public.get_contact_event_offer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_contact_event_offer(uuid) TO anon, authenticated, service_role;

CREATE FUNCTION public.submit_contact_event_request(p_event_id uuid,p_package_id uuid,p_first_name text,p_last_name text,
  p_email text,p_phone text,p_comment text,p_consent boolean,p_website text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o jsonb; a public.alumnos%ROWTYPE; f text:=trim(coalesce(p_first_name,'')); l text:=trim(coalesce(p_last_name,''));
  em text:=lower(trim(coalesce(p_email,''))); ph text:=trim(coalesce(p_phone,'')); rid uuid:=gen_random_uuid();
  aid uuid; ref text; cm text:=trim(coalesce(p_comment,''));
BEGIN
  -- Serialize event intake and deduplication (email, normalized WhatsApp, verified owner).
  PERFORM pg_advisory_xact_lock(hashtextextended(p_event_id::text,0));
  o := public.get_contact_event_offer(p_event_id);
  IF o IS NULL OR (o->>'can_submit')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'La reserva aún no está habilitada'; END IF;
  IF (o->>'package_id')::uuid <> p_package_id THEN RAISE EXCEPTION 'Paquete inválido'; END IF;
  IF auth.uid() IS NOT NULL THEN
    SELECT * INTO a FROM public.alumnos WHERE user_id=auth.uid() LIMIT 1;
    IF FOUND THEN aid:=a.id; f:=trim(a.nombre); l:=trim(coalesce(a.apellido,'')); em:=lower(trim(a.email)); END IF;
  END IF;
  IF p_consent IS DISTINCT FROM true OR coalesce(p_website,'')<>'' OR length(f) NOT BETWEEN 2 AND 80
    OR length(l) NOT BETWEEN 2 AND 80 OR length(em)>150 OR em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    OR ph !~ '^[+0-9() .-]+$' OR length(regexp_replace(ph,'\D','','g')) NOT BETWEEN 8 AND 15 OR length(cm)>600 THEN
    RAISE EXCEPTION 'Revisá tus datos y autorizá el contacto';
  END IF;
  IF EXISTS (SELECT 1 FROM public.event_enrollment_requests WHERE event_id=p_event_id AND
    (lower(email)=em OR regexp_replace(phone,'\D','','g')=regexp_replace(ph,'\D','','g') OR (aid IS NOT NULL AND requester_alumno_id=aid))) THEN
    RETURN jsonb_build_object('ok',true); -- No identity, status or reference disclosure by declared email.
  END IF;
  IF (SELECT count(*) FROM public.event_enrollment_requests WHERE event_id=p_event_id AND created_at>now()-interval '15 minutes')>=40 THEN
    RAISE EXCEPTION 'Probá de nuevo en unos minutos';
  END IF;
  ref:='JORNADA-'||upper(substr(replace(rid::text,'-',''),1,12));
  INSERT INTO public.event_enrollment_requests(id,reference,event_id,package_id,requester_user_id,requester_alumno_id,
    email,phone,people_count,attendees,comment,estimated_unit_price,estimated_total,currency,contact_consent,final_conditions_accepted,consent_version)
  VALUES(rid,ref,p_event_id,p_package_id,auth.uid(),aid,em,ph,1,jsonb_build_array(jsonb_build_object('firstName',f,'lastName',l)),cm,
    (o->>'price')::numeric,(o->>'price')::numeric,o->>'currency',true,true,'contact-only-v1');
  INSERT INTO public.event_enrollment_request_history(request_id,actor_user_id,action,to_status,details)
  VALUES(rid,auth.uid(),'solicitud_recibida','recibida',jsonb_build_object('source','contact_only','payment_enabled',false));
  RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.submit_contact_event_request(uuid,uuid,text,text,text,text,text,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_contact_event_request(uuid,uuid,text,text,text,text,text,boolean,text) TO anon, authenticated, service_role;

CREATE FUNCTION public.admin_review_contact_event_request(p_request_id uuid,p_status text,p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.event_enrollment_requests%ROWTYPE;
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()),false) THEN RAISE EXCEPTION 'Solo administración'; END IF;
  SELECT * INTO r FROM public.event_enrollment_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.events WHERE id=r.event_id AND metadata->>'booking_mode'='contact_only') THEN RAISE EXCEPTION 'Solicitud inválida'; END IF;
  IF p_status NOT IN ('recibida','en_revision','rechazada') OR length(trim(coalesce(p_note,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Estado o motivo inválidos'; END IF;
  UPDATE public.event_enrollment_requests SET status=p_status,admin_notes=trim(p_note),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() WHERE id=r.id;
  INSERT INTO public.event_enrollment_request_history(request_id,actor_user_id,action,from_status,to_status,review_note)
    VALUES(r.id,auth.uid(),'revision_contacto',r.status,p_status,trim(p_note));
  RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.admin_review_contact_event_request(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_review_contact_event_request(uuid,text,text) TO authenticated,service_role;