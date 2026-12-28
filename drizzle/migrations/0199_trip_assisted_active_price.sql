-- San Luis / venta asistida: el importe vigente sale de la etapa de precio activa (get_package_active_price).
-- Solo redefine dos funciones con la misma firma; no modifica datos, etapas, reservas ni permisos.
CREATE OR REPLACE FUNCTION public.get_trip_assisted_offer(p_event_id uuid, p_package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record;pkg record;terms jsonb;ap record;pkg_found boolean;
BEGIN
 SELECT e.*,p.assisted_sale_enabled,p.assisted_validity_hours INTO c FROM public.trip_capacity_events e JOIN public.trip_capacity_pools p ON p.id=e.pool_id WHERE e.event_id=p_event_id;
 IF NOT FOUND OR NOT c.assisted_sale_enabled THEN RETURN jsonb_build_object('ok',false,'error','Venta asistida no habilitada'); END IF;
 SELECT p.*,m.native_payment_plan_id INTO pkg FROM public.event_packages p JOIN public.trip_capacity_packages m ON m.package_id=p.id AND m.pool_id=c.pool_id WHERE p.id=p_package_id AND p.event_id=p_event_id AND p.activo;
 pkg_found:=FOUND;
 terms:=public._trip_assisted_terms(p_event_id);
 -- Importe vigente: la etapa de precio configurada en administración (misma fuente que el alta por administración).
 IF pkg_found THEN SELECT * INTO ap FROM public.get_package_active_price(p_package_id); pkg_found:=FOUND; END IF;
 IF NOT pkg_found OR ap.precio IS NULL OR ap.precio<=0 OR coalesce(ap.currency,pkg.currency) IS DISTINCT FROM 'ARS' OR nullif(terms->>'version','') IS NULL OR length(coalesce(terms->>'text',''))<200 THEN RETURN jsonb_build_object('ok',false,'error','Paquete o condiciones no disponibles'); END IF;
 RETURN jsonb_build_object('ok',true,'price',ap.precio,'stage_id',ap.stage_id,'stage_nombre',ap.stage_nombre,'offer_id',md5(p_package_id::text||'|'||ap.precio::text||'|'||coalesce(ap.stage_id::text,'base')),'package',pkg.nombre,'currency','ARS','terms',terms,'validity_hours',c.assisted_validity_hours,'automatic_payment_enabled',false,'check_in',c.check_in,'check_out',c.check_out);
END $function$;

CREATE OR REPLACE FUNCTION public.submit_trip_assisted_booking(p_booking_id uuid, p_secret text, p_event_id uuid, p_package_id uuid, p_attendees jsonb, p_email text, p_phone text, p_terms_version text, p_accept boolean, p_extra_night boolean DEFAULT false, p_comment text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record;pkg record;offer jsonb;b record;a jsonb;rid uuid;pid uuid;holder uuid;i integer:=0;n integer;today date:=(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;snap jsonb;terms jsonb;payload_hash text;expired record;v_price numeric;legal_version text;client_offer text;v_emails text[];
BEGIN
 IF p_booking_id IS NULL OR p_secret IS NULL OR p_secret !~ '^[a-fA-F0-9]{64}$' OR p_accept IS DISTINCT FROM true OR p_email IS NULL OR lower(trim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(p_email)>150 OR length(coalesce(p_phone,''))<8 OR length(p_phone)>30 OR jsonb_typeof(p_attendees) IS DISTINCT FROM 'array' OR jsonb_array_length(p_attendees) NOT BETWEEN 1 AND 6 OR length(coalesce(p_comment,''))>600 THEN RAISE EXCEPTION 'Revisá los datos y aceptá las condiciones'; END IF;
 n:=jsonb_array_length(p_attendees);
 payload_hash:=encode(extensions.digest(jsonb_build_object('event',p_event_id,'package',p_package_id,'attendees',p_attendees,'email',lower(trim(p_email)),'phone',p_phone,'version',p_terms_version,'extra',p_extra_night,'comment',p_comment)::text,'sha256'),'hex');
 SELECT e.*,p.assisted_validity_hours INTO c FROM public.trip_capacity_events e JOIN public.trip_capacity_pools p ON p.id=e.pool_id WHERE e.event_id=p_event_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Evento fuera de venta asistida'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=c.pool_id FOR UPDATE;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id;
 IF FOUND THEN
  IF b.receipt_hash<>encode(extensions.digest(p_secret,'sha256'),'hex') OR b.request_hash<>payload_hash THEN RAISE EXCEPTION 'Reintento inconsistente'; END IF;
  RETURN public._trip_assisted_receipt(b.id)||jsonb_build_object('duplicate',true);
 END IF;
 offer:=public.get_trip_assisted_offer(p_event_id,p_package_id);
 IF offer->>'ok'<>'true' THEN RAISE EXCEPTION 'Venta no disponible: %',offer->>'error'; END IF;
 -- La versión legal puede venir sola (cliente anterior) o con el identificador de la oferta vista: '<versión>@oferta:<id>'.
 legal_version:=split_part(p_terms_version,'@oferta:',1);client_offer:=nullif(split_part(p_terms_version,'@oferta:',2),'');
 terms:=offer->'terms';IF legal_version IS DISTINCT FROM terms->>'version' THEN RAISE EXCEPTION 'Las condiciones cambiaron; volvé a leerlas'; END IF;
 -- El importe siempre sale del servidor (etapa vigente); si la oferta vista ya no es la vigente se exige reconfirmar.
 v_price:=(offer->>'price')::numeric;
 IF v_price IS NULL OR v_price<=0 THEN RAISE EXCEPTION 'Venta no disponible: importe vigente sin definir'; END IF;
 IF client_offer IS NOT NULL AND client_offer IS DISTINCT FROM offer->>'offer_id' THEN RAISE EXCEPTION 'El importe vigente cambió. Revisá el precio actualizado y volvé a confirmar; no se creó ninguna reserva.'; END IF;
 -- Una solicitud en revisión del mismo pool conserva sus condiciones: el alta pública no crea otra reserva para ese contacto o asistente.
 v_emails:=ARRAY(SELECT lower(trim(p_email)) UNION SELECT lower(trim(x->>'email')) FROM jsonb_array_elements(p_attendees) x WHERE x->>'email' IS NOT NULL);
 IF EXISTS(SELECT 1 FROM public.event_enrollment_requests q JOIN public.trip_capacity_events qe ON qe.event_id=q.event_id WHERE qe.pool_id=c.pool_id AND q.status IN ('en_revision','aprobada_cotizacion') AND (lower(trim(q.email))=ANY(v_emails) OR EXISTS(SELECT 1 FROM jsonb_array_elements(q.attendees) qa WHERE lower(trim(qa->>'email'))=ANY(v_emails)))) THEN RAISE EXCEPTION 'Para continuar con esta inscripción escribinos a la escuela. No se creó ninguna reserva ni se solicitó dinero.'; END IF;
 IF p_extra_night AND c.check_in<>'2027-01-18' THEN RAISE EXCEPTION 'La noche previa no corresponde a este camp'; END IF;
 FOR expired IN SELECT bk.id FROM public.trip_assisted_bookings bk WHERE bk.pool_id=c.pool_id AND bk.expires_at<now() AND NOT EXISTS(SELECT 1 FROM public.reservation_payments p JOIN public.trip_assisted_reservations l ON l.reservation_id=p.reservation_id WHERE l.booking_id=bk.id AND p.status='validado' AND p.anulado_at IS NULL) LOOP
  PERFORM set_config('app.trip_assisted',expired.id::text,true);
  UPDATE public.event_reservations r SET reservation_status='cancelada',estado='cancelada',cancelled_at=now(),updated_at=now() FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id AND l.booking_id=expired.id AND r.cancelled_at IS NULL;
  IF FOUND THEN INSERT INTO public.trip_assisted_history(booking_id,action,details) VALUES(expired.id,'vigencia_vencida',jsonb_build_object('sin_pagos',true)); END IF;
 END LOOP;
 IF coalesce((public.get_trip_request_capacity(p_event_id,p_package_id)->>'remaining')::integer,0)<n THEN RAISE EXCEPTION 'No hay plazas suficientes en el alojamiento compartido'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_attendees) x WHERE length(trim(coalesce(x->>'firstName','')))<2 OR length(x->>'firstName')>50 OR length(trim(coalesce(x->>'lastName','')))<2 OR length(x->>'lastName')>50 OR lower(trim(coalesce(x->>'email',''))) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(x->>'email')>150) OR (SELECT count(DISTINCT lower(trim(x->>'email'))) FROM jsonb_array_elements(p_attendees) x)<>n THEN RAISE EXCEPTION 'Identificá cada participante con nombre, apellido y email individual distinto'; END IF;
 IF EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id=r.event_id JOIN jsonb_array_elements(p_attendees) person ON lower(trim(person->>'email'))=lower(trim(coalesce(r.external_email,(SELECT email FROM public.alumnos WHERE id=r.alumno_id)))) WHERE e.pool_id=c.pool_id AND e.check_in<c.check_out AND e.check_out>c.check_in AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada')) THEN RAISE EXCEPTION 'Una persona ya tiene una reserva en fechas superpuestas; revisá su enlace o contactá administración'; END IF;
 SELECT p.*,m.native_payment_plan_id INTO pkg FROM public.event_packages p JOIN public.trip_capacity_packages m ON m.package_id=p.id WHERE p.id=p_package_id;
 snap:=public.build_payment_plan_snapshot(pkg.native_payment_plan_id,v_price,today);
 IF (snap->'calculated'->>'total')::numeric IS DISTINCT FROM v_price OR (SELECT sum((x->>'monto')::numeric) FROM jsonb_array_elements(snap->'calculated'->'installments') x) IS DISTINCT FROM v_price THEN RAISE EXCEPTION 'Plan de cuotas inconsistente'; END IF;
 INSERT INTO public.trip_assisted_bookings(id,pool_id,event_id,package_id,receipt_hash,request_hash,reference,email,phone,attendees,comment,extra_night_interest,terms_snapshot,accepted_by,expires_at)
 VALUES(p_booking_id,c.pool_id,p_event_id,p_package_id,encode(extensions.digest(p_secret,'sha256'),'hex'),payload_hash,'SL27-'||upper(replace(p_booking_id::text,'-','')),lower(trim(p_email)),p_phone,p_attendees,coalesce(p_comment,''),coalesce(p_extra_night,false),terms,auth.uid(),now()+make_interval(hours=>c.assisted_validity_hours));
 PERFORM set_config('app.trip_assisted',p_booking_id::text,true);
 FOR a IN SELECT * FROM jsonb_array_elements(p_attendees) LOOP
  holder:=public._trip_assisted_verified_holder(a->>'email',i);
  pid:=CASE WHEN holder IS NULL THEN gen_random_uuid() ELSE NULL END;rid:=gen_random_uuid();
  IF holder IS NULL THEN INSERT INTO public.event_external_participants(id,nombre,apellido,email,telefono,notas) VALUES(pid,trim(a->>'firstName'),trim(a->>'lastName'),lower(trim(a->>'email')),p_phone,'Identidad declarada en venta asistida; validación administrativa pendiente'); END IF;
  INSERT INTO public.trip_assisted_reservations(booking_id,attendee_index,reservation_id) VALUES(p_booking_id,i,rid);
  INSERT INTO public.event_reservations(id,event_id,alumno_id,external_participant_id,external_email,external_first_name,external_last_name,package_id,package_nombre_snapshot,reservation_status,payment_status,estado,metodo_pago,amount_total,amount_paid,balance_due,price_snapshot,currency_snapshot,moneda,monto,payment_plan_id,payment_plan_name_snapshot,payment_plan_snapshot,created_by,accepted_terms,terminos_pendientes,terminos_aceptados_at,terminos_version_aceptada,terminos_snapshot)
  VALUES(rid,p_event_id,holder,pid,lower(trim(a->>'email')),trim(a->>'firstName'),trim(a->>'lastName'),p_package_id,pkg.nombre,'pendiente_pago','no_informado','pendiente_pago','transferencia',v_price,0,v_price,v_price,'ARS','ARS',v_price,pkg.native_payment_plan_id,'30% / 35% / 35%',snap,'public_assisted',true,false,now(),terms->>'version',terms||jsonb_build_object('booking_id',p_booking_id,'participant',a,'accepted_contact',lower(trim(p_email)),'accepted_at',now(),'accepted_user_id',auth.uid(),'channel','checkout_publico','identity_verified',holder IS NOT NULL,'price',v_price,'price_stage',jsonb_build_object('id',offer->'stage_id','nombre',offer->'stage_nombre'),'currency','ARS','plan',snap));
  PERFORM public.materialize_reservation_installments(rid);
  IF (SELECT sum(amount) FROM public.reservation_installments WHERE reservation_id=rid) IS DISTINCT FROM v_price THEN RAISE EXCEPTION 'No se pudieron materializar las cuotas'; END IF;
  INSERT INTO public.reservation_status_history(reservation_id,new_reservation_status,new_payment_status,changed_by,changed_by_role,note) VALUES(rid,'pendiente_pago','no_informado',auth.uid(),'participante','Reserva asistida con condiciones aceptadas, pendiente de validación y seña');
  i:=i+1;
 END LOOP;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(p_booking_id,auth.uid(),'reserva_creada',jsonb_build_object('people',n,'terms_version',terms->>'version','sin_pago',true));
 INSERT INTO public.admin_notification_events(tipo,prioridad,reservation_id,payload,deduplication_key) VALUES('trip_assisted_booking','general',rid,jsonb_build_object('titulo','Nueva reserva San Luis pendiente de validación y seña','booking_id',p_booking_id,'event_id',p_event_id,'personas',n),'trip_assisted_booking:'||p_booking_id) ON CONFLICT(deduplication_key) DO NOTHING;
 PERFORM set_config('app.trip_assisted','',true);
 RETURN public._trip_assisted_receipt(p_booking_id);
END $function$;
