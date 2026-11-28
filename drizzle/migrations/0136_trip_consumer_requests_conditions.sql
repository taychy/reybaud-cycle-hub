CREATE TABLE public.event_consumer_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event_id uuid NOT NULL REFERENCES public.events(id),submission_id uuid NOT NULL,receipt_hash text NOT NULL,kind text NOT NULL CHECK(kind IN ('baja','arrepentimiento')),
 contact_email text NOT NULL,reference text NOT NULL DEFAULT '',message text NOT NULL DEFAULT '',reservation_id uuid REFERENCES public.event_reservations(id),identity_state text NOT NULL DEFAULT 'pendiente' CHECK(identity_state IN ('pendiente','enlace_validado','sesion_validada','admin_validada')),
 status text NOT NULL DEFAULT 'recibida' CHECK(status IN ('recibida','en_revision','cerrada')),created_at timestamptz NOT NULL DEFAULT now(),reviewed_at timestamptz,reviewed_by uuid,review_note text,UNIQUE(event_id,submission_id));
GRANT SELECT ON public.event_consumer_requests TO authenticated;
GRANT ALL ON public.event_consumer_requests TO service_role;
ALTER TABLE public.event_consumer_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY consumer_requests_admin_read ON public.event_consumer_requests FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin') OR public.is_super_admin(auth.uid()));
CREATE TABLE public.event_consumer_request_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),request_id uuid NOT NULL REFERENCES public.event_consumer_requests(id),actor_id uuid,action text NOT NULL,details jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.event_consumer_request_history TO authenticated;
GRANT ALL ON public.event_consumer_request_history TO service_role;
ALTER TABLE public.event_consumer_request_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY consumer_history_admin_read ON public.event_consumer_request_history FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin') OR public.is_super_admin(auth.uid()));
CREATE OR REPLACE FUNCTION public.submit_event_consumer_request(p_event_id uuid,p_kind text,p_email text,p_reference text,p_message text,p_submission_id uuid,p_receipt_secret text,p_access_token text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE c public.event_consumer_requests%ROWTYPE; rid uuid; identity text:='pendiente'; mail text:=lower(trim(p_email)); h text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.trip_capacity_events WHERE event_id=p_event_id) OR p_kind NOT IN ('baja','arrepentimiento') OR p_submission_id IS NULL OR mail IS NULL OR mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(mail)>254 OR length(coalesce(p_reference,''))>150 OR length(coalesce(p_message,''))>2000 OR p_receipt_secret IS NULL OR p_receipt_secret !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Revisá el contacto y los datos de la solicitud.'; END IF;
 h:=encode(digest(p_receipt_secret,'sha256'),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_event_id::text||p_submission_id::text,0));
 SELECT * INTO c FROM public.event_consumer_requests WHERE event_id=p_event_id AND submission_id=p_submission_id;
 IF FOUND THEN
 IF c.receipt_hash<>h OR (c.kind,c.contact_email,c.reference,c.message) IS DISTINCT FROM (p_kind,mail,trim(coalesce(p_reference,'')),trim(coalesce(p_message,''))) THEN RAISE EXCEPTION 'La solicitud ya fue registrada. Conservá la constancia original.'; END IF;
 RETURN jsonb_build_object('ok',true,'receipt_code',c.id,'received_at',c.created_at,'status',c.status);
 END IF;
 IF p_access_token IS NOT NULL AND length(p_access_token)>=32 THEN
 SELECT r.id INTO rid FROM public.event_reservations r LEFT JOIN public.alumnos a ON a.id=r.alumno_id LEFT JOIN public.event_external_participants ext ON ext.id=r.external_participant_id
 WHERE r.event_id=p_event_id AND (r.access_token=p_access_token OR ext.access_token=p_access_token) AND lower(trim(coalesce(r.external_email,a.email,'')))=mail;
 IF rid IS NOT NULL THEN identity:='enlace_validado'; END IF;
 END IF;
 IF rid IS NULL AND auth.uid() IS NOT NULL THEN
 SELECT r.id INTO rid FROM public.event_reservations r JOIN public.alumnos a ON a.id=r.alumno_id
 WHERE r.event_id=p_event_id AND (a.user_id=auth.uid() OR lower(a.email)=lower(auth.jwt()->>'email')) AND lower(trim(a.email))=mail ORDER BY r.created_at DESC LIMIT 1;
 IF rid IS NOT NULL THEN identity:='sesion_validada'; END IF;
 END IF;
 INSERT INTO public.event_consumer_requests(event_id,submission_id,receipt_hash,kind,contact_email,reference,message,reservation_id,identity_state) VALUES(p_event_id,p_submission_id,h,p_kind,mail,trim(coalesce(p_reference,'')),trim(coalesce(p_message,'')),rid,identity) RETURNING * INTO c;
 INSERT INTO public.event_consumer_request_history(request_id,actor_id,action,details) VALUES(c.id,auth.uid(),'recibida',jsonb_build_object('kind',p_kind,'identity_state',identity));
 RETURN jsonb_build_object('ok',true,'receipt_code',c.id,'received_at',c.created_at,'status',c.status);
END; $$;
REVOKE ALL ON FUNCTION public.submit_event_consumer_request(uuid,text,text,text,text,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_event_consumer_request(uuid,text,text,text,text,uuid,text,text) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.get_event_consumer_receipt(p_receipt_code uuid,p_receipt_secret text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT jsonb_build_object('receipt_code',id,'received_at',created_at,'status',status,'kind',kind) FROM public.event_consumer_requests WHERE id=p_receipt_code AND receipt_hash=encode(digest(p_receipt_secret,'sha256'),'hex') $$;
REVOKE ALL ON FUNCTION public.get_event_consumer_receipt(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_event_consumer_receipt(uuid,text) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_review_event_consumer_request(p_request_id uuid,p_status text,p_note text,p_reservation_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.event_consumer_requests%ROWTYPE; prior text;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin') OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 IF p_status NOT IN ('en_revision','cerrada') OR length(trim(coalesce(p_note,'')))<3 OR length(p_note)>2000 THEN RAISE EXCEPTION 'Registrá el resultado de la revisión.'; END IF;
 SELECT * INTO c FROM public.event_consumer_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud no encontrada'; END IF;
 IF p_reservation_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.event_reservations r LEFT JOIN public.alumnos a ON a.id=r.alumno_id WHERE r.id=p_reservation_id AND r.event_id=c.event_id AND lower(trim(coalesce(r.external_email,a.email,'')))=c.contact_email) THEN RAISE EXCEPTION 'La reserva y el contacto no corresponden a esta solicitud.'; END IF;
 IF c.status=p_status AND c.review_note=trim(p_note) AND (p_reservation_id IS NULL OR c.reservation_id=p_reservation_id) THEN RETURN jsonb_build_object('ok',true,'status',c.status); END IF;
 prior:=current_setting('app.consumer_internal',true); PERFORM set_config('app.consumer_internal','on',true);
 UPDATE public.event_consumer_requests SET status=p_status,review_note=trim(p_note),reviewed_at=now(),reviewed_by=auth.uid(),reservation_id=coalesce(p_reservation_id,reservation_id),identity_state=CASE WHEN p_reservation_id IS NOT NULL THEN 'admin_validada' ELSE identity_state END WHERE id=c.id;
 PERFORM set_config('app.consumer_internal',coalesce(prior,''),true);
 INSERT INTO public.event_consumer_request_history(request_id,actor_id,action,details) VALUES(c.id,auth.uid(),'revision_administrativa',jsonb_build_object('from',c.status,'to',p_status,'note',trim(p_note),'reservation_id',coalesce(p_reservation_id,c.reservation_id),'money_executed',false));
 RETURN jsonb_build_object('ok',true,'status',p_status,'money_executed',false);
END; $$;
REVOKE ALL ON FUNCTION public.admin_review_event_consumer_request(uuid,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_review_event_consumer_request(uuid,text,text,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public._consumer_request_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'La constancia se conserva para auditoría.'; END IF;
 IF current_setting('app.consumer_internal',true) IS DISTINCT FROM 'on' OR (NEW.event_id,NEW.submission_id,NEW.receipt_hash,NEW.kind,NEW.contact_email,NEW.reference,NEW.message,NEW.created_at) IS DISTINCT FROM (OLD.event_id,OLD.submission_id,OLD.receipt_hash,OLD.kind,OLD.contact_email,OLD.reference,OLD.message,OLD.created_at) THEN RAISE EXCEPTION 'La solicitud original es inmutable; usá revisión administrativa.'; END IF; RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public._consumer_request_immutable() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER consumer_request_immutable BEFORE UPDATE OR DELETE ON public.event_consumer_requests FOR EACH ROW EXECUTE FUNCTION public._consumer_request_immutable();
CREATE OR REPLACE FUNCTION public._consumer_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'El historial es inmutable.'; END; $$;
REVOKE ALL ON FUNCTION public._consumer_history_immutable() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER consumer_history_immutable BEFORE UPDATE OR DELETE ON public.event_consumer_request_history FOR EACH ROW EXECUTE FUNCTION public._consumer_history_immutable();
CREATE OR REPLACE FUNCTION public._trip_native_checkout_ready(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(public._trip_native_terms_ready(e.id) AND e.metadata->'terms_validation'->>'consumer_controls_verified'='true' AND coalesce(e.metadata->'terms_validation'->>'source_sha256','') ~ '^[a-fA-F0-9]{64}$'
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['name','tax_id','address','contact']) k WHERE nullif(trim(e.metadata->'terms_validation'->'provider'->>k),'') IS NULL)
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['insurer','validity','risks','limits','exclusions']) k WHERE nullif(trim(e.metadata->'terms_validation'->'insurance'->>k),'') IS NULL),false) FROM public.events e WHERE e.id=p_event_id $$;
REVOKE ALL ON FUNCTION public._trip_native_checkout_ready(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._trip_native_checkout_ready(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public._trip_native_due_amount(p_reservation_id uuid,p_date date)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT least(coalesce(r.balance_due,r.amount_total,0),coalesce(sum(greatest(0,coalesce(i.balance_due,i.amount-coalesce(i.paid_amount,0)))) FILTER(WHERE i.installment_type='sena' OR i.due_date<=p_date),0))
 FROM public.event_reservations r JOIN public.reservation_installments i ON i.reservation_id=r.id WHERE r.id=p_reservation_id AND coalesce(i.status,'') NOT IN ('pagada','condonada','anulada') GROUP BY r.balance_due,r.amount_total $$;
REVOKE ALL ON FUNCTION public._trip_native_due_amount(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._trip_native_due_amount(uuid,date) TO service_role;
CREATE OR REPLACE FUNCTION public.get_trip_native_payment_context(p_reservation_id uuid,p_access_token text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; amount_now numeric;
BEGIN
 SELECT res.* INTO r FROM public.event_reservations res JOIN public.trip_capacity_events t ON t.event_id=res.event_id LEFT JOIN public.alumnos a ON a.id=res.alumno_id LEFT JOIN public.event_external_participants x ON x.id=res.external_participant_id
 WHERE res.id=p_reservation_id AND ((auth.uid() IS NOT NULL AND (a.user_id=auth.uid() OR lower(a.email)=lower(auth.jwt()->>'email'))) OR (p_access_token IS NOT NULL AND length(p_access_token)>=32 AND (res.access_token=p_access_token OR x.access_token=p_access_token)));
 IF NOT FOUND THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 amount_now:=public._trip_native_due_amount(r.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date);
 RETURN jsonb_build_object('event_id',r.event_id,'reservation_id',r.id,'currency',r.currency_snapshot,'price',r.amount_total,'paid',r.amount_paid,'balance',r.balance_due,'due_now',coalesce(amount_now,0),'terms_pending',r.terminos_pendientes,'can_pay',false,'payment_enabled',false,
 'blocker',CASE WHEN public._trip_native_checkout_ready(r.event_id) IS DISTINCT FROM true THEN 'Faltan condiciones aprobadas, identificación completa del prestador o detalle acreditado del seguro.' WHEN r.terminos_pendientes THEN 'Falta la aceptación expresa de las condiciones por este participante.' ELSE 'Cobro cerrado hasta la validación integral de seña y cuenta corriente del evento.' END);
END; $$;
REVOKE ALL ON FUNCTION public.get_trip_native_payment_context(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trip_native_payment_context(uuid,text) TO anon,authenticated,service_role;