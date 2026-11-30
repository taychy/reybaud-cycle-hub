-- Optional external manual deposit for contact-only events. Never a Reybaud payment or ledger entry.
ALTER TABLE public.event_enrollment_requests ADD COLUMN contact_terms jsonb;
CREATE TABLE public.event_contact_external_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES public.event_enrollment_requests(id),
  event_id uuid NOT NULL REFERENCES public.events(id),
  amount numeric NOT NULL,
  currency text NOT NULL,
  recipient text NOT NULL,
  alias_snapshot text NOT NULL,
  package_name_snapshot text NOT NULL,
  total_snapshot numeric NOT NULL,
  remaining_snapshot numeric NOT NULL,
  reference text,
  verification_note text NOT NULL,
  verified_by uuid NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.event_contact_external_confirmations TO authenticated;
GRANT ALL ON public.event_contact_external_confirmations TO service_role;
ALTER TABLE public.event_contact_external_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY contact_external_admin_read ON public.event_contact_external_confirmations FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
CREATE UNIQUE INDEX contact_external_reference_unique ON public.event_contact_external_confirmations(event_id,recipient,lower(reference))
WHERE reference IS NOT NULL;

CREATE FUNCTION public._contact_external_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN RAISE EXCEPTION 'Constancia externa inmutable; no representa un pago de Reybaud'; END $$;
REVOKE ALL ON FUNCTION public._contact_external_immutable() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER contact_external_immutable BEFORE UPDATE OR DELETE ON public.event_contact_external_confirmations
FOR EACH ROW EXECUTE FUNCTION public._contact_external_immutable();

CREATE FUNCTION public._contact_event_alias_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.metadata->>'booking_mode'='contact_only' AND NEW.metadata->'external_deposit'->>'required'='true'
    AND (NEW.is_active OR NEW.show_public OR NEW.metadata->'contact_booking'->>'enabled'='true'
      OR NEW.metadata->'external_deposit'->>'manual_confirmation_enabled'='true')
    AND (length(trim(coalesce(NEW.metadata->'external_deposit'->>'alias','')))=0
      OR length(trim(coalesce(NEW.metadata->'external_deposit'->>'recipient','')))=0) THEN
    RAISE EXCEPTION 'Falta alias y titular verificados: evento y confirmación deben permanecer deshabilitados';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._contact_event_alias_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER contact_event_alias_guard BEFORE INSERT OR UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public._contact_event_alias_guard();

CREATE OR REPLACE FUNCTION public.get_contact_event_offer(p_event_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.events%ROWTYPE; packages jsonb; dep jsonb; configured boolean; alias_ready boolean; admin_ok boolean;
BEGIN
  admin_ok:=coalesce(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()),false);
  SELECT * INTO e FROM public.events WHERE id=p_event_id AND metadata->>'booking_mode'='contact_only';
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT admin_ok AND NOT(e.is_active AND e.show_public AND e.estado_publicacion='publicado') THEN RETURN NULL; END IF;
  dep:=e.metadata->'external_deposit'; configured:=e.metadata->'contact_booking' ? 'package_options';
  alias_ready:=dep->>'required' IS DISTINCT FROM 'true' OR length(trim(coalesce(dep->>'alias','')))>0;
  SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.nombre,'price',p.precio,'currency',p.currency,
    'includes',coalesce(e.metadata->'contact_booking'->'package_options'->p.id::text->'includes','[]'::jsonb),
    'brunch',coalesce((e.metadata->'contact_booking'->'package_options'->p.id::text->>'brunch')::boolean,false),
    'shower',coalesce((e.metadata->'contact_booking'->'package_options'->p.id::text->>'shower')::boolean,false)) ORDER BY p.sort_order,p.id)
  INTO packages FROM public.event_packages p WHERE p.event_id=e.id AND p.activo AND p.sin_alojamiento
    AND (NOT coalesce(configured,false) OR e.metadata->'contact_booking'->'package_options' ? p.id::text);
  IF packages IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('event_id',e.id,'title',e.title,'date',e.date,'location',e.location,'image_url',e.image_url,
    'image_credit',e.metadata->>'image_credit','image_fallback',e.metadata->>'image_fallback','hotel_gallery',e.metadata->'hotel_gallery',
    'description',e.description,'includes',e.incluye,'distance_km',e.metadata->'distance_km','elevation_m',e.metadata->'elevation_m',
    'packages',packages,'package_id',packages->0->'id','package_name',packages->0->'name','price',packages->0->'price','currency',packages->0->'currency',
    'deposit',jsonb_build_object('required',dep->>'required'='true','amount',dep->'amount','currency',dep->>'currency','recipient',dep->>'recipient','alias_ready',alias_ready),
    'can_submit',e.is_active AND e.show_public AND e.estado_publicacion='publicado' AND e.metadata->'contact_booking'->>'enabled'='true' AND alias_ready,
    'draft',e.estado_publicacion='borrador');
END $$;
REVOKE ALL ON FUNCTION public.get_contact_event_offer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_contact_event_offer(uuid) TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public._contact_request_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_pkg public.event_packages%ROWTYPE; dep jsonb; cfg jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM public.events WHERE id = NEW.event_id AND metadata->>'booking_mode' = 'contact_only') THEN
    SELECT metadata->'external_deposit',metadata->'contact_booking' INTO dep,cfg FROM public.events WHERE id=NEW.event_id;
    SELECT * INTO v_pkg FROM public.event_packages WHERE id = NEW.package_id AND event_id = NEW.event_id;
    IF NOT FOUND OR NOT v_pkg.sin_alojamiento OR NEW.people_count <> 1
      OR jsonb_array_length(NEW.attendees) <> 1 OR NEW.extra_night_interest OR NEW.hotel_validated
      OR NEW.status NOT IN ('recibida','en_revision','rechazada') OR NEW.approved_unit_price IS NOT NULL
      OR NOT NEW.contact_consent OR NOT NEW.final_conditions_accepted THEN
      RAISE EXCEPTION 'Solicitud de jornada inválida; sin alojamiento, pago ni confirmación automática';
    END IF;
    IF coalesce(cfg ? 'package_options',false) AND NOT (cfg->'package_options' ? NEW.package_id::text) THEN RAISE EXCEPTION 'Modalidad no habilitada'; END IF;
    IF TG_OP = 'INSERT' THEN
      IF dep->>'required'='true' AND (NEW.consent_version IS DISTINCT FROM 'contact-only-v2' OR length(trim(coalesce(dep->>'alias','')))=0) THEN
        RAISE EXCEPTION 'Recepción externa cerrada o consentimiento inválido';
      END IF;
      NEW.contact_terms:=jsonb_build_object('package_name',v_pkg.nombre,'deposit_required',dep->>'required'='true',
        'deposit_amount',dep->'amount','deposit_currency',dep->>'currency','recipient',dep->>'recipient','version','contact-only-v2');
      IF NEW.estimated_unit_price <> v_pkg.precio OR NEW.estimated_total <> v_pkg.precio OR NEW.currency <> v_pkg.currency THEN
        RAISE EXCEPTION 'Precio de solicitud inválido';
      END IF;
    ELSE
      IF NEW.contact_terms IS DISTINCT FROM OLD.contact_terms THEN RAISE EXCEPTION 'Condiciones originales inmutables'; END IF;
      IF EXISTS(SELECT 1 FROM public.event_contact_external_confirmations WHERE request_id=OLD.id) AND NEW.status<>'en_revision' THEN
        RAISE EXCEPTION 'Lugar ya confirmado externamente; sin cancelación automática';
      END IF;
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

CREATE OR REPLACE FUNCTION public.submit_contact_event_request(p_event_id uuid,p_package_id uuid,p_first_name text,p_last_name text,
  p_email text,p_phone text,p_comment text,p_consent boolean,p_website text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o jsonb; a public.alumnos%ROWTYPE; f text:=trim(coalesce(p_first_name,'')); l text:=trim(coalesce(p_last_name,''));
  em text:=lower(trim(coalesce(p_email,''))); ph text:=trim(coalesce(p_phone,'')); rid uuid:=gen_random_uuid();
  aid uuid; ref text; chosen jsonb; cm text:=trim(coalesce(p_comment,''));
BEGIN
  -- Serialize event intake and deduplication (email, normalized WhatsApp, verified owner).
  PERFORM pg_advisory_xact_lock(hashtextextended(p_event_id::text,0));
  o := public.get_contact_event_offer(p_event_id);
  IF o IS NULL OR (o->>'can_submit')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'La reserva aún no está habilitada'; END IF;
  SELECT value INTO chosen FROM jsonb_array_elements(o->'packages') WHERE value->>'id'=p_package_id::text;
  IF chosen IS NULL THEN RAISE EXCEPTION 'Paquete inválido'; END IF;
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
    (chosen->>'price')::numeric,(chosen->>'price')::numeric,chosen->>'currency',true,true,'contact-only-v2');
  INSERT INTO public.event_enrollment_request_history(request_id,actor_user_id,action,to_status,details)
  VALUES(rid,auth.uid(),'solicitud_recibida','recibida',jsonb_build_object('source','contact_only','payment_enabled',false));
  RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.submit_contact_event_request(uuid,uuid,text,text,text,text,text,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_contact_event_request(uuid,uuid,text,text,text,text,text,boolean,text) TO anon, authenticated, service_role;

CREATE FUNCTION public.admin_confirm_contact_external_deposit(p_request_id uuid,p_received_amount numeric,p_currency text,
 p_recipient text,p_note text,p_reference text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.event_enrollment_requests%ROWTYPE; e public.events%ROWTYPE; dep jsonb; ref text:=nullif(trim(coalesce(p_reference,'')),'');
BEGIN
 IF NOT coalesce(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()),false) THEN RAISE EXCEPTION 'Solo administración'; END IF;
 SELECT * INTO r FROM public.event_enrollment_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud inexistente'; END IF;
 SELECT * INTO e FROM public.events WHERE id=r.event_id AND metadata->>'booking_mode'='contact_only' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Evento inválido'; END IF;
 dep:=e.metadata->'external_deposit';
 IF NOT(e.is_active AND e.show_public AND e.estado_publicacion='publicado') OR dep->>'manual_confirmation_enabled' IS DISTINCT FROM 'true'
   OR length(trim(coalesce(dep->>'alias','')))=0 OR dep->>'required' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Confirmación externa cerrada; falta alias o habilitación'; END IF;
 IF r.status NOT IN('recibida','en_revision') OR r.contact_terms IS NULL
   OR (r.contact_terms->>'deposit_required')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Solicitud no confirmable'; END IF;
 IF p_received_amount IS NULL OR p_received_amount<=0 OR p_received_amount IS DISTINCT FROM (r.contact_terms->>'deposit_amount')::numeric
   OR p_received_amount IS DISTINCT FROM (dep->>'amount')::numeric OR p_received_amount>r.estimated_total
   OR p_currency IS DISTINCT FROM r.contact_terms->>'deposit_currency' OR p_currency IS DISTINCT FROM dep->>'currency'
   OR p_recipient IS DISTINCT FROM r.contact_terms->>'recipient' OR p_recipient IS DISTINCT FROM dep->>'recipient'
   OR length(trim(coalesce(p_note,''))) NOT BETWEEN 3 AND 1000 OR length(coalesce(ref,''))>200 THEN RAISE EXCEPTION 'Verificá importe, moneda, titular y motivo; no es un ingreso Reybaud'; END IF;
 IF EXISTS(SELECT 1 FROM public.event_contact_external_confirmations WHERE request_id=r.id) THEN
   RETURN jsonb_build_object('ok',true,'already_verified',true); END IF;
 INSERT INTO public.event_contact_external_confirmations(request_id,event_id,amount,currency,recipient,alias_snapshot,package_name_snapshot,total_snapshot,remaining_snapshot,reference,verification_note,verified_by)
 VALUES(r.id,e.id,p_received_amount,p_currency,p_recipient,trim(dep->>'alias'),r.contact_terms->>'package_name',r.estimated_total,r.estimated_total-p_received_amount,ref,trim(p_note),auth.uid());
 UPDATE public.event_enrollment_requests SET status='en_revision',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() WHERE id=r.id;
 INSERT INTO public.event_enrollment_request_history(request_id,actor_user_id,action,from_status,to_status,review_note,details)
 VALUES(r.id,auth.uid(),'external_deposit_verified',r.status,'en_revision',trim(p_note),jsonb_build_object('amount',p_received_amount,'currency',p_currency,'recipient',p_recipient,'off_ledger',true));
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.admin_confirm_contact_external_deposit(uuid,numeric,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_confirm_contact_external_deposit(uuid,numeric,text,text,text,text) TO authenticated,service_role;
