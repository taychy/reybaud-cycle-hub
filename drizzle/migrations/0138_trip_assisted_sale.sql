ALTER TABLE public.trip_capacity_pools ADD COLUMN assisted_sale_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.trip_capacity_pools ADD COLUMN assisted_manual_payment_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.trip_capacity_pools ADD COLUMN assisted_validity_hours integer NOT NULL DEFAULT 48 CHECK(assisted_validity_hours BETWEEN 1 AND 168);
CREATE TABLE public.trip_assisted_bookings (
 id uuid PRIMARY KEY, pool_id uuid NOT NULL REFERENCES public.trip_capacity_pools(id),event_id uuid NOT NULL REFERENCES public.events(id),package_id uuid NOT NULL REFERENCES public.event_packages(id),
 receipt_hash text NOT NULL,request_hash text NOT NULL,reference text NOT NULL UNIQUE,email text NOT NULL,phone text NOT NULL,attendees jsonb NOT NULL,comment text NOT NULL DEFAULT '',extra_night_interest boolean NOT NULL DEFAULT false,
 terms_snapshot jsonb NOT NULL,accepted_at timestamptz NOT NULL DEFAULT now(),accepted_by uuid,expires_at timestamptz NOT NULL,validated_by uuid,validated_at timestamptz,validation_note text,created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.trip_assisted_bookings TO authenticated; GRANT ALL ON public.trip_assisted_bookings TO service_role;
ALTER TABLE public.trip_assisted_bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY assisted_booking_admin_read ON public.trip_assisted_bookings FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
CREATE TABLE public.trip_assisted_reservations (
 booking_id uuid NOT NULL REFERENCES public.trip_assisted_bookings(id),attendee_index integer NOT NULL,reservation_id uuid NOT NULL UNIQUE REFERENCES public.event_reservations(id) DEFERRABLE INITIALLY DEFERRED,PRIMARY KEY(booking_id,attendee_index)
);
GRANT SELECT ON public.trip_assisted_reservations TO authenticated;GRANT ALL ON public.trip_assisted_reservations TO service_role;
ALTER TABLE public.trip_assisted_reservations ENABLE ROW LEVEL SECURITY;
CREATE POLICY assisted_reservation_admin_read ON public.trip_assisted_reservations FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
CREATE TABLE public.trip_assisted_receipts (
 id uuid PRIMARY KEY,booking_id uuid NOT NULL REFERENCES public.trip_assisted_bookings(id),account_id uuid NOT NULL REFERENCES public.cuentas_mp(id),reference text NOT NULL,method text NOT NULL CHECK(method IN ('transferencia','efectivo')),amount numeric NOT NULL CHECK(amount>0),payment_date date NOT NULL,note text NOT NULL,actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(account_id,reference)
);
GRANT SELECT ON public.trip_assisted_receipts TO authenticated;GRANT ALL ON public.trip_assisted_receipts TO service_role;
ALTER TABLE public.trip_assisted_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY assisted_receipt_admin_read ON public.trip_assisted_receipts FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
CREATE TABLE public.trip_assisted_receipt_allocations (
 receipt_id uuid NOT NULL REFERENCES public.trip_assisted_receipts(id),payment_id uuid NOT NULL UNIQUE REFERENCES public.reservation_payments(id) DEFERRABLE INITIALLY DEFERRED,reservation_id uuid NOT NULL REFERENCES public.event_reservations(id),amount numeric NOT NULL CHECK(amount>0),PRIMARY KEY(receipt_id,reservation_id)
);
GRANT SELECT ON public.trip_assisted_receipt_allocations TO authenticated;GRANT ALL ON public.trip_assisted_receipt_allocations TO service_role;
ALTER TABLE public.trip_assisted_receipt_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY assisted_allocation_admin_read ON public.trip_assisted_receipt_allocations FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
CREATE TABLE public.trip_assisted_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),booking_id uuid NOT NULL REFERENCES public.trip_assisted_bookings(id),actor uuid,action text NOT NULL,details jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.trip_assisted_history TO authenticated;GRANT ALL ON public.trip_assisted_history TO service_role;
ALTER TABLE public.trip_assisted_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY assisted_history_admin_read ON public.trip_assisted_history FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
CREATE OR REPLACE FUNCTION public._trip_assisted_reservation_row(n public.event_reservations,o public.event_reservations,op text) RETURNS public.event_reservations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b record;ctx text:=current_setting('app.trip_assisted',true);paid numeric;expected numeric;
BEGIN
 SELECT bk.*,p.assisted_sale_enabled INTO b FROM public.trip_assisted_reservations l JOIN public.trip_assisted_bookings bk ON bk.id=l.booking_id JOIN public.trip_capacity_pools p ON p.id=bk.pool_id WHERE l.reservation_id=CASE WHEN op='DELETE' THEN o.id ELSE n.id END;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva sin origen asistido'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF op='DELETE' THEN RAISE EXCEPTION 'Conservá la reserva y su historial'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM public.reservation_payments WHERE reservation_id=n.id AND status='validado' AND anulado_at IS NULL;
 IF op='INSERT' THEN
  IF ctx IS DISTINCT FROM b.id::text OR NOT b.assisted_sale_enabled OR n.event_id<>b.event_id OR n.package_id<>b.package_id OR n.created_by<>'public_assisted' OR n.alumno_id IS NOT NULL OR n.amount_paid<>0 OR n.confirmed_at IS NOT NULL OR n.reservation_status<>'pendiente_pago' OR NOT n.accepted_terms OR n.terminos_pendientes OR n.terminos_snapshot->>'booking_id'<>b.id::text THEN RAISE EXCEPTION 'Alta asistida inconsistente'; END IF;
 ELSE
  IF (n.event_id,n.package_id,n.alumno_id,n.external_participant_id,n.external_email,n.external_first_name,n.external_last_name,n.amount_total,n.price_snapshot,n.currency_snapshot,n.moneda,n.monto,n.payment_plan_id,n.payment_plan_snapshot,n.accepted_terms,n.terminos_pendientes,n.terminos_snapshot,n.terminos_aceptados_at,n.terminos_version_aceptada) IS DISTINCT FROM (o.event_id,o.package_id,o.alumno_id,o.external_participant_id,o.external_email,o.external_first_name,o.external_last_name,o.amount_total,o.price_snapshot,o.currency_snapshot,o.moneda,o.monto,o.payment_plan_id,o.payment_plan_snapshot,o.accepted_terms,o.terminos_pendientes,o.terminos_snapshot,o.terminos_aceptados_at,o.terminos_version_aceptada) THEN RAISE EXCEPTION 'Identidad, precio, condiciones y plan son inmutables'; END IF;
  IF o.cancelled_at IS NOT NULL AND (n.cancelled_at,n.reservation_status) IS DISTINCT FROM (o.cancelled_at,o.reservation_status) THEN RAISE EXCEPTION 'No se reactiva una reserva cancelada'; END IF;
  IF (n.cancelled_at,n.reservation_status) IS DISTINCT FROM (o.cancelled_at,o.reservation_status) THEN
   IF n.reservation_status='cancelada' THEN
    IF ctx IS DISTINCT FROM b.id::text OR (paid>0 AND (auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())))) THEN RAISE EXCEPTION 'Cancelación solo por circuito auditado'; END IF;
   ELSIF n.reservation_status<>'confirmada' OR ctx IS DISTINCT FROM b.id::text THEN RAISE EXCEPTION 'Estado solo por acreditación auditada'; END IF;
  END IF;
 END IF;
 IF n.amount_paid IS DISTINCT FROM paid OR n.balance_due IS DISTINCT FROM greatest(0,n.amount_total-paid) THEN RAISE EXCEPTION 'Saldo debe coincidir con pagos reales del evento'; END IF;
 IF n.reservation_status='confirmada' OR n.confirmed_at IS NOT NULL THEN
  SELECT coalesce(sum(amount) FILTER(WHERE installment_type='sena' OR due_date<=(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),0) INTO expected FROM public.reservation_installments WHERE reservation_id=n.id;
  IF b.validated_at IS NULL OR paid<=0 OR (o.confirmed_at IS NULL AND paid<expected) THEN RAISE EXCEPTION 'Confirmación exige validación administrativa y seña/vencidos acreditados'; END IF;
 END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public._trip_assisted_reservation_row(public.event_reservations,public.event_reservations,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public._trip_assisted_terms(p_event_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT metadata->'assisted_sale'->'terms' FROM public.events WHERE id=p_event_id $$;
REVOKE ALL ON FUNCTION public._trip_assisted_terms(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.get_trip_assisted_offer(p_event_id uuid,p_package_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c record;pkg record;terms jsonb;
BEGIN
 SELECT e.*,p.assisted_sale_enabled,p.assisted_validity_hours INTO c FROM public.trip_capacity_events e JOIN public.trip_capacity_pools p ON p.id=e.pool_id WHERE e.event_id=p_event_id;
 IF NOT FOUND OR NOT c.assisted_sale_enabled THEN RETURN jsonb_build_object('ok',false,'error','Venta asistida no habilitada'); END IF;
 SELECT p.*,m.native_payment_plan_id INTO pkg FROM public.event_packages p JOIN public.trip_capacity_packages m ON m.package_id=p.id AND m.pool_id=c.pool_id WHERE p.id=p_package_id AND p.event_id=p_event_id AND p.activo;
 terms:=public._trip_assisted_terms(p_event_id);
 IF NOT FOUND OR pkg.precio<=0 OR pkg.currency<>'ARS' OR nullif(terms->>'version','') IS NULL OR length(coalesce(terms->>'text',''))<200 THEN RETURN jsonb_build_object('ok',false,'error','Paquete o condiciones no disponibles'); END IF;
 RETURN jsonb_build_object('ok',true,'price',pkg.precio,'package',pkg.nombre,'currency','ARS','terms',terms,'validity_hours',c.assisted_validity_hours,'automatic_payment_enabled',false,'check_in',c.check_in,'check_out',c.check_out);
END $$;
REVOKE ALL ON FUNCTION public.get_trip_assisted_offer(uuid,uuid) FROM PUBLIC;GRANT EXECUTE ON FUNCTION public.get_trip_assisted_offer(uuid,uuid) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public._trip_assisted_receipt(p_booking_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object('ok',true,'reference',b.reference,'expires_at',b.expires_at,'validated',b.validated_at IS NOT NULL,'booking_id',b.id,'event_id',b.event_id,'terms',b.terms_snapshot,'automatic_payment_enabled',false,'transfer',CASE WHEN b.validated_at IS NOT NULL AND (b.expires_at>now() OR EXISTS(SELECT 1 FROM public.event_reservations rr JOIN public.trip_assisted_reservations ll ON ll.reservation_id=rr.id WHERE ll.booking_id=b.id AND rr.confirmed_at IS NOT NULL AND rr.cancelled_at IS NULL)) AND EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL AND r.balance_due>0) THEN e.metadata->'assisted_sale'->'transfer' ELSE NULL END,
 'reservations',(SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',concat_ws(' ',r.external_first_name,r.external_last_name),'package',r.package_nombre_snapshot,'total',r.amount_total,'paid',r.amount_paid,'balance',r.balance_due,'status',r.reservation_status,'confirmed_at',r.confirmed_at,'due_now',public._trip_native_due_amount(r.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),'installments',(SELECT jsonb_agg(jsonb_build_object('label',label,'amount',amount,'paid',paid_amount,'due_date',due_date) ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id=r.id)) ORDER BY l.attendee_index) FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id))
 FROM public.trip_assisted_bookings b JOIN public.events e ON e.id=b.event_id WHERE b.id=p_booking_id $$;
REVOKE ALL ON FUNCTION public._trip_assisted_receipt(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.get_trip_assisted_booking(p_booking_id uuid,p_secret text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_secret IS NULL OR length(p_secret)<64 OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_bookings WHERE id=p_booking_id AND receipt_hash=encode(extensions.digest(p_secret,'sha256'),'hex')) THEN RAISE EXCEPTION 'Enlace de reserva inválido'; END IF;
 RETURN public._trip_assisted_receipt(p_booking_id);
END $$;
REVOKE ALL ON FUNCTION public.get_trip_assisted_booking(uuid,text) FROM PUBLIC;GRANT EXECUTE ON FUNCTION public.get_trip_assisted_booking(uuid,text) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.submit_trip_assisted_booking(p_booking_id uuid,p_secret text,p_event_id uuid,p_package_id uuid,p_attendees jsonb,p_email text,p_phone text,p_terms_version text,p_accept boolean,p_extra_night boolean DEFAULT false,p_comment text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c record;pkg record;offer jsonb;b record;a jsonb;rid uuid;pid uuid;i integer:=0;n integer;today date:=(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;snap jsonb;terms jsonb;payload_hash text;expired record;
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
 terms:=offer->'terms';IF p_terms_version IS DISTINCT FROM terms->>'version' THEN RAISE EXCEPTION 'Las condiciones cambiaron; volvé a leerlas'; END IF;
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
 snap:=public.build_payment_plan_snapshot(pkg.native_payment_plan_id,pkg.precio,today);
 IF (snap->'calculated'->>'total')::numeric IS DISTINCT FROM pkg.precio OR (SELECT sum((x->>'monto')::numeric) FROM jsonb_array_elements(snap->'calculated'->'installments') x) IS DISTINCT FROM pkg.precio THEN RAISE EXCEPTION 'Plan de cuotas inconsistente'; END IF;
 INSERT INTO public.trip_assisted_bookings(id,pool_id,event_id,package_id,receipt_hash,request_hash,reference,email,phone,attendees,comment,extra_night_interest,terms_snapshot,accepted_by,expires_at)
 VALUES(p_booking_id,c.pool_id,p_event_id,p_package_id,encode(extensions.digest(p_secret,'sha256'),'hex'),payload_hash,'SL27-'||upper(replace(p_booking_id::text,'-','')),lower(trim(p_email)),p_phone,p_attendees,coalesce(p_comment,''),coalesce(p_extra_night,false),terms,auth.uid(),now()+make_interval(hours=>c.assisted_validity_hours));
 PERFORM set_config('app.trip_assisted',p_booking_id::text,true);
 FOR a IN SELECT * FROM jsonb_array_elements(p_attendees) LOOP
  pid:=gen_random_uuid();rid:=gen_random_uuid();
  INSERT INTO public.event_external_participants(id,nombre,apellido,email,telefono,notas) VALUES(pid,trim(a->>'firstName'),trim(a->>'lastName'),lower(trim(a->>'email')),p_phone,'Identidad declarada en venta asistida; validación administrativa pendiente');
  INSERT INTO public.trip_assisted_reservations(booking_id,attendee_index,reservation_id) VALUES(p_booking_id,i,rid);
  INSERT INTO public.event_reservations(id,event_id,external_participant_id,external_email,external_first_name,external_last_name,package_id,package_nombre_snapshot,reservation_status,payment_status,estado,metodo_pago,amount_total,amount_paid,balance_due,price_snapshot,currency_snapshot,moneda,monto,payment_plan_id,payment_plan_name_snapshot,payment_plan_snapshot,created_by,accepted_terms,terminos_pendientes,terminos_aceptados_at,terminos_version_aceptada,terminos_snapshot)
  VALUES(rid,p_event_id,pid,lower(trim(a->>'email')),trim(a->>'firstName'),trim(a->>'lastName'),p_package_id,pkg.nombre,'pendiente_pago','no_informado','pendiente_pago','transferencia',pkg.precio,0,pkg.precio,pkg.precio,'ARS','ARS',pkg.precio,pkg.native_payment_plan_id,'30% / 35% / 35%',snap,'public_assisted',true,false,now(),terms->>'version',terms||jsonb_build_object('booking_id',p_booking_id,'participant',a,'accepted_contact',lower(trim(p_email)),'accepted_at',now(),'accepted_user_id',auth.uid(),'channel','checkout_publico','identity_verified',false,'price',pkg.precio,'currency','ARS','plan',snap));
  PERFORM public.materialize_reservation_installments(rid);
  IF (SELECT sum(amount) FROM public.reservation_installments WHERE reservation_id=rid) IS DISTINCT FROM pkg.precio THEN RAISE EXCEPTION 'No se pudieron materializar las cuotas'; END IF;
  INSERT INTO public.reservation_status_history(reservation_id,new_reservation_status,new_payment_status,changed_by,changed_by_role,note) VALUES(rid,'pendiente_pago','no_informado',auth.uid(),'participante','Reserva asistida con condiciones aceptadas, pendiente de validación y seña');
  i:=i+1;
 END LOOP;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(p_booking_id,auth.uid(),'reserva_creada',jsonb_build_object('people',n,'terms_version',terms->>'version','sin_pago',true));
 INSERT INTO public.admin_notification_events(tipo,prioridad,reservation_id,payload,deduplication_key) VALUES('trip_assisted_booking','general',rid,jsonb_build_object('titulo','Nueva reserva San Luis pendiente de validación y seña','booking_id',p_booking_id,'event_id',p_event_id,'personas',n),'trip_assisted_booking:'||p_booking_id) ON CONFLICT(deduplication_key) DO NOTHING;
 PERFORM set_config('app.trip_assisted','',true);
 RETURN public._trip_assisted_receipt(p_booking_id);
END $$;
REVOKE ALL ON FUNCTION public.submit_trip_assisted_booking(uuid,text,uuid,uuid,jsonb,text,text,text,boolean,boolean,text) FROM PUBLIC;GRANT EXECUTE ON FUNCTION public.submit_trip_assisted_booking(uuid,text,uuid,uuid,jsonb,text,text,text,boolean,boolean,text) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_validate_trip_assisted_booking(p_booking_id uuid,p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b record;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración'; END IF;
 IF length(trim(coalesce(p_note,'')))<5 THEN RAISE EXCEPTION 'Registrá validación de identidad, alojamiento y medio de Viajes'; END IF;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF b.expires_at<now() OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL) THEN RAISE EXCEPTION 'La reserva venció o fue cancelada'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.events e JOIN public.cuenta_mp_routing route ON route.cuenta_mp_id=(e.metadata->'assisted_sale'->>'account_id')::uuid JOIN public.cuentas_mp c ON c.id=route.cuenta_mp_id WHERE e.id=b.event_id AND route.unidad_negocio='viaje_camp' AND route.activa AND c.activa AND nullif(e.metadata->'assisted_sale'->'transfer'->>'alias','') IS NOT NULL) THEN RAISE EXCEPTION 'Faltan instrucciones reales y ruteo de Viajes'; END IF;
 UPDATE public.trip_assisted_bookings SET validated_by=auth.uid(),validated_at=now(),validation_note=trim(p_note),expires_at=greatest(expires_at,now()+interval '48 hours') WHERE id=b.id;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b.id,auth.uid(),'validacion_administrativa',jsonb_build_object('note',trim(p_note),'sin_pago',true));
 RETURN public._trip_assisted_receipt(b.id);
END $$;
REVOKE ALL ON FUNCTION public.admin_validate_trip_assisted_booking(uuid,text) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.admin_validate_trip_assisted_booking(uuid,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_get_trip_assisted_booking(p_booking_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración'; END IF;RETURN public._trip_assisted_receipt(p_booking_id); END $$;
REVOKE ALL ON FUNCTION public.admin_get_trip_assisted_booking(uuid) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.admin_get_trip_assisted_booking(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_register_trip_assisted_payment(p_booking_id uuid,p_receipt_id uuid,p_amount numeric,p_reference text,p_method text,p_date date,p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b record;prev record;account uuid;rec record;n integer;allocated numeric;part numeric;pid uuid;idx integer:=0;due numeric;capacity record;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración'; END IF;
 IF p_receipt_id IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_amount::text IN ('NaN','Infinity','-Infinity') OR length(trim(coalesce(p_reference,'')))<3 OR length(p_reference)>150 OR p_method NOT IN ('transferencia','efectivo') OR p_date IS NULL OR p_date>(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date OR length(trim(coalesce(p_note,'')))<5 THEN RAISE EXCEPTION 'Registrá importe real, referencia, fecha y validación del ingreso'; END IF;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 SELECT * INTO capacity FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF NOT capacity.assisted_manual_payment_enabled THEN RAISE EXCEPTION 'Acreditación manual no habilitada'; END IF;
 SELECT (metadata->'assisted_sale'->>'account_id')::uuid INTO account FROM public.events WHERE id=b.event_id;
 IF NOT EXISTS(SELECT 1 FROM public.cuenta_mp_routing r JOIN public.cuentas_mp c ON c.id=r.cuenta_mp_id WHERE r.cuenta_mp_id=account AND r.unidad_negocio='viaje_camp' AND r.activa AND c.activa) THEN RAISE EXCEPTION 'Cuenta de Viajes no habilitada'; END IF;
 SELECT * INTO prev FROM public.trip_assisted_receipts WHERE id=p_receipt_id;
 IF FOUND THEN
  IF prev.booking_id<>b.id OR prev.amount<>p_amount OR prev.reference<>lower(trim(p_reference)) OR prev.method<>p_method OR prev.payment_date<>p_date THEN RAISE EXCEPTION 'Reintento de comprobante inconsistente'; END IF;
  RETURN public._trip_assisted_receipt(b.id)||jsonb_build_object('duplicate',true);
 END IF;
 IF b.validated_at IS NULL OR (b.expires_at<now() AND NOT EXISTS(SELECT 1 FROM public.event_reservations rr JOIN public.trip_assisted_reservations ll ON ll.reservation_id=rr.id WHERE ll.booking_id=b.id AND rr.confirmed_at IS NOT NULL AND rr.cancelled_at IS NULL)) THEN RAISE EXCEPTION 'Validá identidad y alojamiento dentro de la vigencia antes de acreditar'; END IF;
 PERFORM 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id ORDER BY l.attendee_index FOR UPDATE OF r;
 SELECT count(*) INTO n FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL;
 IF n=0 OR p_amount>(SELECT coalesce(sum(r.balance_due),0) FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL) THEN RAISE EXCEPTION 'Importe supera saldo o reserva cancelada'; END IF;
 IF EXISTS(SELECT 1 FROM public.reservation_payments WHERE status='validado' AND anulado_at IS NULL AND lower(trim(payment_reference))=lower(trim(p_reference)) AND (cuenta_mp_id=account OR cuenta_mp_id IS NULL)) THEN RAISE EXCEPTION 'Esa referencia ya representa un ingreso registrado; no duplicar'; END IF;
 INSERT INTO public.trip_assisted_receipts(id,booking_id,account_id,reference,method,amount,payment_date,note,actor) VALUES(p_receipt_id,b.id,account,lower(trim(p_reference)),p_method,p_amount,p_date,trim(p_note),auth.uid());
 allocated:=0;PERFORM set_config('app.trip_assisted',b.id::text,true);PERFORM set_config('app.trip_assisted_receipt',p_receipt_id::text,true);
 FOR rec IN SELECT r.* FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL ORDER BY l.attendee_index LOOP
  idx:=idx+1;part:=CASE WHEN idx=n THEN p_amount-allocated ELSE trunc(p_amount/n,2) END;allocated:=allocated+part;
  IF part<=0 OR part>rec.balance_due THEN RAISE EXCEPTION 'La distribución por participante excede su saldo'; END IF;
  pid:=gen_random_uuid();INSERT INTO public.trip_assisted_receipt_allocations(receipt_id,payment_id,reservation_id,amount) VALUES(p_receipt_id,pid,rec.id,part);
  INSERT INTO public.reservation_payments(id,reservation_id,amount,currency,original_amount,original_currency,event_currency,exchange_rate_to_event_currency,equivalent_amount_event_currency,payment_date,payment_method,payment_reference,status,review_action,reviewed_at,reviewed_by,review_notes,notes,cuenta_mp_id)
  VALUES(pid,rec.id,part,'ARS',part,'ARS','ARS',1,part,p_date,p_method,trim(p_reference),'validado','validado',now(),auth.uid(),trim(p_note),'Recibo asistido '||p_receipt_id||'; distribución identificada del grupo',account);
  PERFORM public.recalculate_reservation_payment_totals(rec.id);
  SELECT public._trip_native_due_amount(rec.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) INTO due;
  IF due<=0 THEN UPDATE public.event_reservations SET reservation_status='confirmada',estado='confirmada',confirmed_at=coalesce(confirmed_at,now()),updated_at=now() WHERE id=rec.id; END IF;
  INSERT INTO public.reservation_status_history(reservation_id,old_payment_status,new_payment_status,changed_by,changed_by_role,note) VALUES(rec.id,rec.payment_status,'acreditado_manual',auth.uid(),'admin','Ingreso real de Viajes '||trim(p_reference)||': ARS '||part::text);
 END LOOP;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b.id,auth.uid(),'pago_acreditado',jsonb_build_object('receipt',p_receipt_id,'amount',p_amount,'method',p_method,'reference',trim(p_reference),'account',account,'note',trim(p_note)));
 PERFORM set_config('app.trip_assisted','',true);PERFORM set_config('app.trip_assisted_receipt','',true);
 RETURN public._trip_assisted_receipt(b.id);
END $$;
REVOKE ALL ON FUNCTION public.admin_register_trip_assisted_payment(uuid,uuid,numeric,text,text,date,text) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.admin_register_trip_assisted_payment(uuid,uuid,numeric,text,text,date,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_cancel_trip_assisted_booking(p_booking_id uuid,p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE b record;BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) OR length(trim(coalesce(p_note,'')))<5 THEN RAISE EXCEPTION 'Solo administración con motivo'; END IF;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id;IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada';END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;PERFORM set_config('app.trip_assisted',b.id::text,true);
 UPDATE public.event_reservations r SET reservation_status='cancelada',estado='cancelada',cancelled_at=now(),updated_at=now() FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id AND l.booking_id=b.id AND r.cancelled_at IS NULL;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b.id,auth.uid(),'cancelacion_administrativa',jsonb_build_object('note',trim(p_note),'sin_reintegro_automatico',true));
 PERFORM set_config('app.trip_assisted','',true);RETURN public._trip_assisted_receipt(b.id);END $$;
REVOKE ALL ON FUNCTION public.admin_cancel_trip_assisted_booking(uuid,text) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.admin_cancel_trip_assisted_booking(uuid,text) TO authenticated,service_role;
DO $patch$ DECLARE def text; BEGIN
 def:=pg_get_functiondef('public._trip_capacity_native_closed()'::regprocedure);
 def:=replace(def,'BEGIN', 'BEGIN IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=CASE WHEN TG_OP=''DELETE'' THEN OLD.id ELSE NEW.id END) THEN RETURN public._trip_assisted_reservation_row(NEW,OLD,TG_OP); END IF;');
 EXECUTE def;
 IF to_regprocedure('public.link_reservation_to_alumno_by_email()') IS NOT NULL THEN
 def:=pg_get_functiondef('public.link_reservation_to_alumno_by_email()'::regprocedure);
 def:=replace(def,'BEGIN', 'BEGIN IF NEW.created_by=''public_assisted'' AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=NEW.id) THEN RETURN NEW; END IF;');
 EXECUTE def;
 END IF;
END $patch$;
CREATE OR REPLACE FUNCTION public._trip_native_payment_closed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record;receipt record;
BEGIN
 IF TG_OP='UPDATE' AND OLD.reservation_id IS DISTINCT FROM NEW.reservation_id AND EXISTS(SELECT 1 FROM public.trip_capacity_events e JOIN public.event_reservations r ON r.event_id=e.event_id WHERE r.id=OLD.reservation_id) THEN RAISE EXCEPTION 'No se mueve un pago entre reservas'; END IF;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=CASE WHEN TG_OP='DELETE' THEN OLD.reservation_id ELSE NEW.reservation_id END) THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Recibo asistido inmutable: corrección requiere revisión auditada, nunca borrar'; END IF;
  SELECT * INTO a FROM public.trip_assisted_receipt_allocations WHERE payment_id=NEW.id AND reservation_id=NEW.reservation_id;
  SELECT * INTO receipt FROM public.trip_assisted_receipts WHERE id=a.receipt_id;
  IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) OR current_setting('app.trip_assisted_receipt',true) IS DISTINCT FROM receipt.id::text OR NEW.amount IS DISTINCT FROM a.amount OR NEW.currency<>'ARS' OR NEW.status<>'validado' OR NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.cuenta_mp_id IS DISTINCT FROM receipt.account_id OR NEW.payment_method<>receipt.method OR NEW.anulado_at IS NOT NULL OR NEW.mp_payment_id IS NOT NULL OR NEW.equivalent_amount_event_currency IS DISTINCT FROM a.amount OR lower(trim(NEW.payment_reference)) IS DISTINCT FROM receipt.reference THEN RAISE EXCEPTION 'Pago solo por acreditación administrativa identificada'; END IF;
  RETURN NEW;
 END IF;
 IF EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id=r.event_id WHERE r.id=CASE WHEN TG_OP='DELETE' THEN OLD.reservation_id ELSE NEW.reservation_id END) THEN RAISE EXCEPTION 'Cobro automático bloqueado'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
CREATE TRIGGER aaa_trip_assisted_payment_delete BEFORE DELETE ON public.reservation_payments FOR EACH ROW EXECUTE FUNCTION public._trip_native_payment_closed();
CREATE OR REPLACE FUNCTION public._trip_assisted_installment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE b uuid;BEGIN
 SELECT booking_id INTO b FROM public.trip_assisted_reservations WHERE reservation_id=CASE WHEN TG_OP='DELETE' THEN OLD.reservation_id ELSE NEW.reservation_id END;
 IF FOUND THEN
  IF TG_OP='DELETE' OR current_setting('app.trip_assisted',true) IS DISTINCT FROM b::text OR coalesce(NEW.condoned_amount,0)<>0 THEN RAISE EXCEPTION 'Cuotas asistidas solo por circuito auditado'; END IF;
  IF TG_OP='UPDATE' AND (NEW.amount,NEW.due_date,NEW.installment_number,NEW.installment_type) IS DISTINCT FROM (OLD.amount,OLD.due_date,OLD.installment_number,OLD.installment_type) THEN RAISE EXCEPTION 'Calendario y tarifas aceptados inmutables'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;END $$;
REVOKE ALL ON FUNCTION public._trip_assisted_installment_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aaa_trip_assisted_installment_guard BEFORE INSERT OR UPDATE OR DELETE ON public.reservation_installments FOR EACH ROW EXECUTE FUNCTION public._trip_assisted_installment_guard();