CREATE TABLE public.alumno_portal_access_reviews (
 alumno_id uuid PRIMARY KEY REFERENCES public.alumnos(id), blocked boolean NOT NULL DEFAULT true, reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), authority text NOT NULL, revision uuid NOT NULL DEFAULT gen_random_uuid(),
 released_at timestamptz, released_by uuid, release_note text
);
GRANT SELECT ON public.alumno_portal_access_reviews TO authenticated;
GRANT ALL ON public.alumno_portal_access_reviews TO service_role;
ALTER TABLE public.alumno_portal_access_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_read_access_reviews ON public.alumno_portal_access_reviews FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'::public.app_role));
CREATE TABLE public.alumno_portal_access_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), alumno_id uuid NOT NULL REFERENCES public.alumno_portal_access_reviews(alumno_id),
 action text NOT NULL, actor uuid, authority text NOT NULL, note text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), review_snapshot jsonb
);
GRANT SELECT ON public.alumno_portal_access_audit TO authenticated;
GRANT ALL ON public.alumno_portal_access_audit TO service_role;
ALTER TABLE public.alumno_portal_access_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_read_access_audit ON public.alumno_portal_access_audit FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'::public.app_role));
CREATE FUNCTION public._portal_access_audit_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'El historial de acceso es inmutable' USING ERRCODE='42501'; END $$;
CREATE TRIGGER portal_access_audit_immutable BEFORE UPDATE OR DELETE ON public.alumno_portal_access_audit FOR EACH ROW EXECUTE FUNCTION public._portal_access_audit_immutable();
CREATE FUNCTION public.student_portal_is_blocked() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.alumno_portal_access_reviews r WHERE r.alumno_id=public.current_alumno_id() AND r.blocked)
$$;
REVOKE ALL ON FUNCTION public.student_portal_is_blocked() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.student_portal_is_blocked() TO authenticated,service_role;
CREATE FUNCTION public.student_portal_data_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) OR public.has_role(auth.uid(),'coach'::public.app_role) OR public.has_role(auth.uid(),'deposito'::public.app_role) OR NOT public.student_portal_is_blocked()
$$;
REVOKE ALL ON FUNCTION public.student_portal_data_allowed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.student_portal_data_allowed() TO anon,authenticated,service_role;
CREATE FUNCTION public.admin_list_portal_access_reviews() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RAISE EXCEPTION 'Solo administración autorizada' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('alumno_id',r.alumno_id,'nombre',a.nombre,'apellido',a.apellido,'email',a.email,'blocked',r.blocked,'reason',r.reason,'created_at',r.created_at,'revision',r.revision,'released_at',r.released_at,'released_by',r.released_by,'release_note',r.release_note) ORDER BY a.apellido,a.nombre) FROM public.alumno_portal_access_reviews r JOIN public.alumnos a ON a.id=r.alumno_id),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.admin_list_portal_access_reviews() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_portal_access_reviews() TO authenticated;
CREATE FUNCTION public._portal_access_review_snapshot(p_alumno_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
 'subscriptions',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'plan',p.nombre,'estado',s.estado,'fecha_inicio',s.fecha_inicio,'fecha_fin',s.fecha_fin,'pago_confirmado_at',s.pago_confirmado_at,'precio_final',s.precio_final,'precio_base',s.precio_base,'cancelada_at',s.cancelada_at) ORDER BY s.id) FROM public.suscripciones s LEFT JOIN public.planes p ON p.id=s.plan_id WHERE s.alumno_id=p_alumno_id),'[]'::jsonb),
 'ledger',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.fecha,m.fuente_tabla,m.fuente_id,m.tipo) FROM public.vw_cuenta_corriente_movimientos m WHERE m.alumno_id=p_alumno_id),'[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public._portal_access_review_snapshot(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._portal_access_review_snapshot(uuid) TO service_role;
CREATE FUNCTION public.admin_get_portal_access_review(p_alumno_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE snap jsonb; review public.alumno_portal_access_reviews;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RAISE EXCEPTION 'Solo administración autorizada' USING ERRCODE='42501'; END IF;
 SELECT * INTO review FROM public.alumno_portal_access_reviews WHERE alumno_id=p_alumno_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Caso no encontrado'; END IF;
 snap:=public._portal_access_review_snapshot(p_alumno_id);
 RETURN jsonb_build_object('alumno_id',p_alumno_id,'revision',review.revision,'blocked',review.blocked,'snapshot',snap,'snapshot_hash',md5(snap::text),'audit',coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.occurred_at,h.id) FROM public.alumno_portal_access_audit h WHERE h.alumno_id=p_alumno_id),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.admin_get_portal_access_review(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_get_portal_access_review(uuid) TO authenticated;
CREATE FUNCTION public.admin_release_portal_access(p_alumno_id uuid,p_revision uuid,p_snapshot_hash text,p_note text,p_subscription_reviewed boolean,p_ledger_reviewed boolean,p_confirm boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE review public.alumno_portal_access_reviews; snap jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RAISE EXCEPTION 'Solo administración autorizada' USING ERRCODE='42501'; END IF;
 IF p_confirm IS DISTINCT FROM true OR p_subscription_reviewed IS DISTINCT FROM true OR p_ledger_reviewed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirmá individualmente la revisión de suscripción y cuenta corriente'; END IF;
 IF length(btrim(coalesce(p_note,'')))<10 THEN RAISE EXCEPTION 'Registrá un motivo de al menos 10 caracteres'; END IF;
 SELECT * INTO review FROM public.alumno_portal_access_reviews WHERE alumno_id=p_alumno_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Caso no encontrado'; END IF;
 IF NOT review.blocked THEN RAISE EXCEPTION 'Este caso ya fue liberado'; END IF;
 IF p_revision IS DISTINCT FROM review.revision THEN RAISE EXCEPTION 'El caso cambió; volvé a revisarlo'; END IF;
 PERFORM s.id FROM public.suscripciones s WHERE s.alumno_id=p_alumno_id FOR SHARE;
 snap:=public._portal_access_review_snapshot(p_alumno_id);
 IF p_snapshot_hash IS DISTINCT FROM md5(snap::text) THEN RAISE EXCEPTION 'La cuenta o suscripción cambió; volvé a revisarla'; END IF;
 UPDATE public.alumno_portal_access_reviews SET blocked=false,released_at=now(),released_by=auth.uid(),release_note=btrim(p_note),revision=gen_random_uuid() WHERE alumno_id=p_alumno_id;
 INSERT INTO public.alumno_portal_access_audit(alumno_id,action,actor,authority,note,review_snapshot) VALUES(p_alumno_id,'released',auth.uid(),'Administración autorizada',btrim(p_note),snap);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.admin_release_portal_access(uuid,uuid,text,text,boolean,boolean,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_release_portal_access(uuid,uuid,text,text,boolean,boolean,boolean) TO authenticated;
DO $$ DECLARE p record; BEGIN
 FOR p IN SELECT * FROM pg_policies WHERE schemaname='public' AND tablename=ANY(ARRAY['alumnos','alumno_auth_aliases','suscripciones','entrenamientos','entrenamientos_realizados','registro_sesiones','asistencias','sesiones_extra','feedback_coach','objetivos_alumno','alumno_familiares','alumno_notas','alumno_evaluaciones_coach','alumno_evaluaciones_coach_notas','cuenta_ajustes','pagos_imputaciones','facturas','bajas_solicitudes']) AND roles && ARRAY['authenticated','public']::name[] LOOP
 EXECUTE format('ALTER POLICY %I ON public.%I %s %s',p.policyname,p.tablename,CASE WHEN p.qual IS NOT NULL THEN 'USING (public.student_portal_data_allowed() AND ('||p.qual||'))' ELSE '' END,CASE WHEN p.with_check IS NOT NULL THEN 'WITH CHECK (public.student_portal_data_allowed() AND ('||p.with_check||'))' ELSE '' END);
 END LOOP;
END $$;
CREATE FUNCTION public.check_student_portal_request() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE path text:=coalesce(current_setting('request.path',true),''); method text:=coalesce(current_setting('request.method',true),''); endpoint text;
BEGIN
 IF public.student_portal_data_allowed() THEN RETURN; END IF;
 endpoint:=regexp_replace(path,'^.*/','');
 IF path LIKE '%/rpc/%' THEN
  IF endpoint=ANY(ARRAY['student_portal_is_blocked','has_role','current_alumno_id','get_contact_event_offer','submit_contact_event_request','get_public_jornada','submit_public_jornada','get_public_program','get_waitlist_template_public','submit_waitlist_entry','submit_event_preregistration','submit_event_enrollment_request','get_package_available_spots','get_package_availability_breakdown','event_booking_opening_status','get_trip_request_capacity','get_trip_assisted_offer','get_trip_assisted_booking','submit_trip_assisted_booking','get_promos_tienda_vigentes','get_preorder_reserved_units','get_combo_available_stock','get_coaches_public','get_disponibilidad_ajustada_publica','get_cuenta_publica','cuenta_publica_consume_credit','get_reservation_terms_by_token','accept_reservation_terms_by_token','get_event_rsvp_by_token','create_or_resume_public_rsvp','respond_event_rsvp_with_guest_types','get_date_poll_by_token','get_survey_by_token','validate_survey_token','consume_survey_token','get_guest_reservation_by_token','get_reserva_turnera_by_token','get_reservation_participant_by_token','get_liquidacion_by_token','submit_liquidacion_by_token','get_prospect_roadbook']) THEN RETURN; END IF;
 ELSE
  IF method IN ('GET','HEAD') AND endpoint=ANY(ARRAY['events','event_packages','event_addons','event_results','event_photos','event_announcements','planes','planes_sedes','plan_price_stages','precio_historial','sedes','store_products','store_categories','store_combo_items','store_campaigns','mundial_news']) THEN RETURN; END IF;
 END IF;
 RAISE EXCEPTION 'Acceso al portal de alumno suspendido temporalmente' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION public.check_student_portal_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_student_portal_request() TO anon,authenticated,service_role;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles r,unnest(coalesce(r.rolconfig,ARRAY[]::text[])) c WHERE r.rolname='authenticator' AND c LIKE 'pgrst.db_pre_request=%') THEN RAISE EXCEPTION 'Existe otro control previo de API; integrar antes de aplicar'; END IF; END $$;
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('public.alumno_puede_ver_entrenamientos(uuid)'::regprocedure);
 IF strpos(definition,'a.id = _alumno_id')=0 THEN RAISE EXCEPTION 'El control de entrenamientos cambió; revisar antes de aplicar'; END IF;
 definition:=replace(definition,'a.id = _alumno_id','a.id = _alumno_id AND (NOT EXISTS(SELECT 1 FROM public.alumno_portal_access_reviews r WHERE r.alumno_id=a.id AND r.blocked) OR (auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),''admin''::public.app_role) OR public.has_role(auth.uid(),''coach''::public.app_role) OR public.has_role(auth.uid(),''deposito''::public.app_role))))');
 EXECUTE definition;
END $$;
ALTER ROLE authenticator SET pgrst.db_pre_request='public.check_student_portal_request';
NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
INSERT INTO public.alumno_portal_access_reviews(alumno_id,reason,authority)
SELECT id,'Revisión administrativa individual pendiente · auditoría 02/12/2026','Orden explícita de Scarlett Tayná · 03/12/2026' FROM unnest(ARRAY[
'04517813-e2aa-447f-9319-ed790ec092cb','0ba067cd-79d2-409f-8a91-646832241ba9','1483b554-862b-4daf-9a1f-b6eb4110c6da','192f3879-a610-4698-a45e-9ba70c635085','194cb76e-4653-4d80-ba74-0299cc67d285','1995fe29-99b3-4c00-b4da-8ad163410912','27518adb-c730-408e-be0a-ecdb0638b35e','2b0dc845-4fd2-4e94-a40c-3bd4d9bff0b4','347c23c9-05db-418a-8683-b8a3c5368fe1','3ec962a4-5f86-4198-9a8d-704287cde68e','3f542c04-4261-418d-b7c9-95f75d71a825','45136138-0e87-447c-8221-6c4dd043c809','45fb9231-0ce4-4d4c-9d99-b58ad47c9598','4a4ab9b4-ef59-4755-8fa7-c728b313ec1e','4e0f97d1-9886-4dd9-a8f5-e1b541ed6fd8','505b6f1d-492f-4f0e-a609-cd27dd7c4841','52f96809-54be-4653-bfed-0337b67a5128','58cf096d-cdf5-4ba3-80ec-d9d1826729bf','5cdebb6f-a374-4ae4-ae23-dea66f2bc2cc','614b26e2-240e-47e9-b169-bada3d78a355','64159df6-6953-487f-8411-fc65fa237406','66816613-5be0-46a1-a012-b10bc145f122','67740e9b-845b-48d7-a8ae-7266dab27e28','68e93b84-1025-4ba4-a9e6-8f245dcb76af','70397643-470e-4370-ab27-6a02035e401f','736c48cc-2b11-4a53-b86e-2a82038167b9','9d682eef-4ea7-4b30-9942-c7668b361622','a21da55c-82a7-449f-8bd5-599ff51819e7','a8b989a3-839c-4b10-9814-9931af8b7250','aa9dd878-3b96-4635-a684-50e6f0e4358b','ad2389ca-0d64-469b-a368-590ec339e9ed','b0378645-70eb-495d-ade9-78d1986da52d','b4cd6202-33a8-455c-8f0c-ee042eb78e2b','b775372a-b4b5-4a92-90b5-bcc60ece0f39','ba22e2ab-9c1f-414b-aaff-be175b71dcd4','bafb2564-3ed0-4b90-b133-53c089a08c76','bbe46231-d999-4a4f-b76d-8fa3e20e750e','bd5d4850-dd84-486b-8028-6d9a0b8fc498','befa5a47-c8a8-4dd4-994e-26eba1a25007','bfb3da17-9525-4fb5-8233-f99d86506111','c8c3b36f-260a-4722-884d-fe923b6e2661','cc06b69b-5fa9-43d5-9b61-bf33c861b61a','d309f112-8166-45d7-8a7e-2cf7c1bdce38','d48f9c9e-d802-4a5f-912e-484cc54bcb05','d6353b1f-1204-42c6-823a-79af2ffbee38','d99d922a-42a3-4f01-afce-45c2fc3891ec','ddd9beb9-d486-4daa-b77f-f3064f5347a0','e08bde18-a452-4626-9c77-ea9494cdf7d4','e48684b6-4cf3-44b3-9068-14c5e228aee5','e5fc4199-03fc-49d2-afa8-0327a9bdca34','e60473d4-1c42-4b01-97cf-cd77ef4527bc','e86ddde5-2de8-4424-b889-7edf277cd267','f15e0ed9-4dd3-4aa9-ad98-9e62ea039350','f2f7af0d-fe03-4339-8718-2d0680204fdb','fa9d2726-2bd2-40a7-8033-8b4389a00a6a']::uuid[]) id;
INSERT INTO public.alumno_portal_access_audit(alumno_id,action,authority,note) SELECT alumno_id,'blocked',authority,reason FROM public.alumno_portal_access_reviews;
DO $$ BEGIN IF (SELECT count(*) FROM public.alumno_portal_access_reviews WHERE blocked)<>55 THEN RAISE EXCEPTION 'Se requieren exactamente 55 casos'; END IF; END $$;