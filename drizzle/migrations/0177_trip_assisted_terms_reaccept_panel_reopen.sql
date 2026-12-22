-- Reserva asistida: retención sin vencimiento en el circuito estándar, nueva aceptación de condiciones por el participante y reapertura desde el panel.
CREATE OR REPLACE FUNCTION public._trip_native_flow_reservation_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE paid numeric; is_admin boolean:=auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())); pc boolean:=false; reopen boolean:=false; tr boolean:=current_setting('app.trip_assisted_terms',true) IS NOT DISTINCT FROM OLD.id::text;
BEGIN
 PERFORM 1 FROM public.trip_capacity_pools p JOIN public.trip_capacity_events e ON e.pool_id=p.id WHERE e.event_id=OLD.event_id FOR UPDATE OF p;
 -- Cambio de paquete: solo dentro de apply_package_change (marca transaccional de la propia reserva), por Administración,
 -- hacia un paquete activo del mismo viaje e inventario, misma moneda y plan del paquete destino.
 pc:=is_admin AND current_setting('app.trip_package_change',true) IS NOT DISTINCT FROM OLD.id::text
  AND EXISTS(SELECT 1 FROM public.event_packages p JOIN public.trip_capacity_packages m ON m.package_id=p.id JOIN public.trip_capacity_events e ON e.pool_id=m.pool_id AND e.event_id=OLD.event_id WHERE p.id=NEW.package_id AND p.event_id=OLD.event_id AND p.activo)
  AND (NEW.payment_plan_id IS NOT DISTINCT FROM OLD.payment_plan_id OR EXISTS(SELECT 1 FROM public.event_package_payment_plans pl WHERE pl.id=NEW.payment_plan_id AND pl.package_id=NEW.package_id AND pl.activo));
 IF (NEW.created_by,NEW.event_id,CASE WHEN pc THEN OLD.package_id ELSE NEW.package_id END,CASE WHEN public._trip_assisted_identity_link_allowed(NEW,OLD) THEN OLD.alumno_id ELSE NEW.alumno_id END,NEW.external_participant_id,NEW.external_email,NEW.external_first_name,NEW.external_last_name,CASE WHEN pc THEN OLD.price_snapshot ELSE NEW.price_snapshot END,NEW.currency_snapshot,NEW.moneda,CASE WHEN pc THEN OLD.payment_plan_id ELSE NEW.payment_plan_id END,CASE WHEN tr THEN OLD.accepted_terms ELSE NEW.accepted_terms END,CASE WHEN tr THEN OLD.terminos_pendientes ELSE NEW.terminos_pendientes END,CASE WHEN tr THEN OLD.terminos_snapshot ELSE NEW.terminos_snapshot END,CASE WHEN tr THEN OLD.terminos_aceptados_at ELSE NEW.terminos_aceptados_at END,CASE WHEN tr THEN OLD.terminos_version_aceptada ELSE NEW.terminos_version_aceptada END)
  IS DISTINCT FROM (OLD.created_by,OLD.event_id,OLD.package_id,OLD.alumno_id,OLD.external_participant_id,OLD.external_email,OLD.external_first_name,OLD.external_last_name,OLD.price_snapshot,OLD.currency_snapshot,OLD.moneda,OLD.payment_plan_id,OLD.accepted_terms,OLD.terminos_pendientes,OLD.terminos_snapshot,OLD.terminos_aceptados_at,OLD.terminos_version_aceptada)
  THEN RAISE EXCEPTION 'Identidad, paquete, moneda, plan y condiciones aceptadas se conservan: requieren corrección auditada'; END IF;
 -- Reapertura: solo Administración, dentro del circuito auditado de la propia reserva y con autorización individual sin usar;
 -- vuelve siempre a pendiente de pago, nunca a confirmada.
 reopen:=is_admin AND NEW.cancelled_at IS NULL AND NEW.reservation_status='pendiente_pago' AND NEW.confirmed_at IS NULL
  AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.trip_assisted_reopen_authorizations a ON a.booking_id=l.booking_id AND a.used_at IS NULL
   WHERE l.reservation_id=OLD.id AND current_setting('app.trip_assisted',true)='reopen:'||l.booking_id::text);
 IF (OLD.cancelled_at IS NOT NULL OR OLD.reservation_status IN ('cancelada','rechazada')) AND (NEW.cancelled_at,NEW.reservation_status) IS DISTINCT FROM (OLD.cancelled_at,OLD.reservation_status) AND NOT reopen THEN RAISE EXCEPTION 'No se reactiva una reserva cancelada'; END IF;
 SELECT coalesce(sum(coalesce(equivalent_amount_event_currency,amount)),0) INTO paid FROM public.reservation_payments WHERE reservation_id=NEW.id AND status='validado' AND anulado_at IS NULL;
 IF coalesce(NEW.amount_paid,0)>coalesce(OLD.amount_paid,0) AND coalesce(NEW.amount_paid,0)>paid+0.01 THEN RAISE EXCEPTION 'El importe pagado debe corresponder a pagos acreditados de esta reserva'; END IF;
 IF NEW.reservation_status IN ('confirmada','reserva_confirmada') AND coalesce(OLD.reservation_status,'') NOT IN ('confirmada','reserva_confirmada') AND paid<=0 AND NOT is_admin THEN RAISE EXCEPTION 'La reserva se confirma con un pago acreditado o por decisión de Administración'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public._trip_assisted_reopen_paid(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b record; au record; c record; n integer; cnt integer; cap_before integer; cap_after integer; prev_cancel timestamptz; new_exp timestamptz; hours integer; enabled boolean; native boolean; paid numeric; last_action text;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 SELECT assisted_validity_hours,assisted_sale_enabled,native_flow_enabled INTO hours,enabled,native FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF NOT coalesce(enabled,false) THEN RAISE EXCEPTION 'Venta asistida no habilitada'; END IF;
 SELECT * INTO au FROM public.trip_assisted_reopen_authorizations WHERE booking_id=b.id AND used_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reapertura sin autorización individual vigente'; END IF;
 SELECT action INTO last_action FROM public.trip_assisted_history WHERE booking_id=b.id ORDER BY created_at DESC,id DESC LIMIT 1;
 IF last_action IS DISTINCT FROM 'vigencia_vencida' THEN RAISE EXCEPTION 'Solo se reabre una reserva cuya última gestión fue la cancelación automática por vigencia vencida'; END IF;
 n:=jsonb_array_length(b.attendees);
 SELECT count(*),max(r.cancelled_at) INTO cnt,prev_cancel FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id
  WHERE l.booking_id=b.id AND r.cancelled_at IS NOT NULL AND r.reservation_status='cancelada' AND r.estado='cancelada' AND r.confirmed_at IS NULL
   AND r.amount_paid=(SELECT coalesce(sum(coalesce(p.equivalent_amount_event_currency,p.amount)),0) FROM public.reservation_payments p WHERE p.reservation_id=r.id AND p.status='validado' AND p.anulado_at IS NULL);
 IF cnt<>n OR (SELECT count(*) FROM public.trip_assisted_reservations WHERE booking_id=b.id)<>n THEN RAISE EXCEPTION 'Las reservas no están todas canceladas o su importe pagado no coincide con los pagos validados'; END IF;
 SELECT coalesce(sum(coalesce(p.equivalent_amount_event_currency,p.amount)),0) INTO paid FROM public.reservation_payments p JOIN public.trip_assisted_reservations l ON l.reservation_id=p.reservation_id WHERE l.booking_id=b.id AND p.status='validado' AND p.anulado_at IS NULL;
 IF paid<=0 THEN RAISE EXCEPTION 'Sin pagos validados: usar la reapertura por vigencia vencida sin pagos'; END IF;
 SELECT e.* INTO c FROM public.trip_capacity_events e WHERE e.event_id=b.event_id;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations mine ON mine.id=l.reservation_id
   JOIN public.event_reservations r ON r.id<>mine.id AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada')
   JOIN public.trip_capacity_events e ON e.event_id=r.event_id AND e.pool_id=b.pool_id AND e.check_in<c.check_out AND e.check_out>c.check_in
   WHERE l.booking_id=b.id AND (
    lower(trim(coalesce(r.external_email,(SELECT email FROM public.alumnos WHERE id=r.alumno_id))))=lower(trim(coalesce(mine.external_email,(SELECT email FROM public.alumnos WHERE id=mine.alumno_id))))
    OR (mine.alumno_id IS NOT NULL AND r.alumno_id=mine.alumno_id))) THEN RAISE EXCEPTION 'La persona ya tiene otra reserva activa en fechas superpuestas'; END IF;
 -- Cupo: mismas reglas del alojamiento compartido que una reserva nueva, sobre el paquete vigente de cada reserva.
 SELECT min(coalesce((public.get_trip_request_capacity(r.event_id,r.package_id)->>'remaining')::integer,0)) INTO cap_before FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id;
 IF coalesce(cap_before,0)<n THEN RAISE EXCEPTION 'No hay plazas suficientes en el alojamiento compartido'; END IF;
 new_exp:=CASE WHEN coalesce(native,false) THEN 'infinity'::timestamptz ELSE now()+make_interval(hours=>hours) END;
 PERFORM set_config('app.trip_assisted','reopen:'||b.id::text,true);
 UPDATE public.event_reservations r SET reservation_status='pendiente_pago',estado='pendiente_pago',cancelled_at=NULL,updated_at=now() FROM public.trip_assisted_reservations l WHERE l.reservation_id=r.id AND l.booking_id=b.id;
 GET DIAGNOSTICS cnt=ROW_COUNT;
 PERFORM set_config('app.trip_assisted','',true);
 IF cnt<>n THEN RAISE EXCEPTION 'Reapertura incompleta'; END IF;
 SELECT min(coalesce((public.get_trip_request_capacity(r.event_id,r.package_id)->>'remaining')::integer,0)) INTO cap_after FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id;
 IF cap_after<>cap_before-n THEN RAISE EXCEPTION 'El cupo no refleja la reapertura'; END IF;
 UPDATE public.trip_assisted_bookings SET expires_at=new_exp WHERE id=b.id;
 INSERT INTO public.reservation_status_history(reservation_id,old_reservation_status,new_reservation_status,old_payment_status,new_payment_status,changed_by,changed_by_role,note)
  SELECT r.id,'cancelada','pendiente_pago',r.payment_status,r.payment_status,auth.uid(),'admin','Reapertura administrativa autorizada tras cancelación automática por vigencia vencida, con pago validado; pendiente de completar seña y vencidos'
   FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b.id,auth.uid(),'reapertura_administrativa',jsonb_build_object(
  'authority',au.authority,'reason',au.reason,'previous_cancelled_at',prev_cancel,'previous_expires_at',b.expires_at,'new_expires_at',new_exp,
  'people',n,'capacity_remaining_before',cap_before,'capacity_remaining_after',cap_after,
  'sin_pago',false,'pagos_validados',paid,'identity_verified',false,'transfer_enabled',false));
 UPDATE public.trip_assisted_reopen_authorizations SET used_at=now(),previous_cancelled_at=prev_cancel,previous_expires_at=b.expires_at,new_expires_at=new_exp,
  audit=coalesce(audit,'{}'::jsonb)||jsonb_build_object('people',n,'capacity_remaining_before',cap_before,'capacity_remaining_after',cap_after,'pagos_validados',paid) WHERE booking_id=b.id AND used_at IS NULL;
 RETURN jsonb_build_object('ok',true,'booking_id',b.id,'people',n,'expires_at',new_exp,'capacity_remaining_after',cap_after);
END $function$;

REVOKE ALL ON FUNCTION public._trip_assisted_reopen_paid(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public._trip_native_acceptance_snapshot_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.trip_capacity_events WHERE event_id=NEW.event_id) THEN RETURN NEW; END IF;
 -- Re-aceptación de una reserva asistida: solo dentro de su circuito auditado; usa las condiciones vigentes de la inscripción asistida.
 IF OLD.terminos_pendientes AND NOT NEW.terminos_pendientes AND current_setting('app.trip_assisted_terms',true) IS NOT DISTINCT FROM NEW.id::text
  AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=NEW.id) THEN
  IF NEW.cancelled_at IS NOT NULL OR NEW.reservation_status IN ('cancelada','rechazada') THEN RAISE EXCEPTION 'No se aceptan condiciones de una reserva cancelada'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.terminos_pendientes AND NOT NEW.terminos_pendientes THEN IF current_setting('app.terms_internal',true) IS DISTINCT FROM 'on' OR public._trip_native_checkout_ready(NEW.event_id) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Aceptación bloqueada: faltan condiciones validadas, identificación del prestador, detalle del seguro o controles de arrepentimiento y baja'; END IF; IF NEW.cancelled_at IS NOT NULL OR NEW.reservation_status IN ('cancelada','rechazada') THEN RAISE EXCEPTION 'No se aceptan condiciones de una reserva cancelada'; END IF; IF NEW.terminos_version_aceptada IS DISTINCT FROM public.event_terms_snapshot(NEW.event_id)->>'version' THEN RAISE EXCEPTION 'La versión contractual cambió; recargá las condiciones'; END IF; IF (SELECT sum((i->>'monto')::numeric) FROM jsonb_array_elements(NEW.payment_plan_snapshot->'calculated'->'installments') i) IS DISTINCT FROM NEW.amount_total THEN RAISE EXCEPTION 'Plan de pago inconsistente con el precio individual'; END IF; NEW.terminos_snapshot:=NEW.terminos_snapshot||jsonb_build_object('individual_contract',public._trip_native_contract_summary(NEW.id)||jsonb_build_object('terms_version',NEW.terminos_version_aceptada)); END IF; RETURN NEW; END $function$;

-- Condiciones vigentes de la inscripción asistida con el paquete, precio y cuotas reales de la reserva, en el formato que ya muestra /condiciones/:token.
CREATE OR REPLACE FUNCTION public._trip_assisted_terms_view(p_reservation_id uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('politica_sena','','politica_cancelacion','',
  'politica_pagos',concat_ws(E'\n',
   'Participante: '||concat_ws(' ',r.external_first_name,r.external_last_name),
   'Paquete: '||r.package_nombre_snapshot,
   'Precio por participante: '||r.currency_snapshot||' '||replace(to_char(round(r.amount_total),'FM999,999,999,990'),',','.'),
   (SELECT string_agg(i.label||': '||r.currency_snapshot||' '||replace(to_char(round(i.amount),'FM999,999,999,990'),',','.')||' · vence '||to_char(i.due_date,'DD/MM/YYYY'),E'\n' ORDER BY i.installment_number)
     FROM public.reservation_installments i WHERE i.reservation_id=r.id AND coalesce(i.status,'')<>'anulada'),
   'Acreditado a la fecha: '||r.currency_snapshot||' '||replace(to_char(round(coalesce(r.amount_paid,0)),'FM999,999,999,990'),',','.')),
  'reglamento_texto',x.t->>'text','reglamento_url','','version',x.t->>'version')
 FROM public.event_reservations r CROSS JOIN LATERAL (SELECT public._trip_assisted_terms(r.event_id) t) x
 WHERE r.id=p_reservation_id AND nullif(x.t->>'text','') IS NOT NULL AND nullif(x.t->>'version','') IS NOT NULL
$function$;
REVOKE ALL ON FUNCTION public._trip_assisted_terms_view(uuid) FROM PUBLIC,anon,authenticated;

-- Administración pide una nueva aceptación (por ejemplo, tras un cambio de paquete). No acepta por el participante:
-- la aceptación anterior queda intacta hasta que la persona acepte, y luego se conserva como historial.
CREATE OR REPLACE FUNCTION public.admin_request_trip_assisted_terms(p_reservation_id uuid, p_reason text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; bk uuid; t text; exp timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 IF length(trim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'Indicá el motivo de la nueva aceptación (mínimo 10 caracteres)'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 SELECT booking_id INTO bk FROM public.trip_assisted_reservations WHERE reservation_id=r.id;
 IF bk IS NULL THEN RAISE EXCEPTION 'La reserva no pertenece al circuito de inscripción asistida'; END IF;
 IF r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','rechazada') THEN RAISE EXCEPTION 'No se piden condiciones de una reserva cancelada'; END IF;
 IF public._trip_assisted_terms_view(r.id) IS NULL THEN RAISE EXCEPTION 'El viaje no tiene condiciones vigentes cargadas'; END IF;
 IF r.terminos_pendientes AND r.terminos_token IS NOT NULL AND r.terminos_token_expires_at>now() THEN
  RETURN jsonb_build_object('ok',true,'duplicate',true,'token',r.terminos_token,'expires_at',r.terminos_token_expires_at);
 END IF;
 t:=encode(extensions.gen_random_bytes(24),'hex'); exp:=now()+interval '30 days';
 PERFORM set_config('app.terms_internal','on',true); PERFORM set_config('app.trip_assisted_terms',r.id::text,true);
 UPDATE public.event_reservations SET terminos_pendientes=true,terminos_token=t,terminos_token_expires_at=exp,updated_at=now() WHERE id=r.id;
 PERFORM set_config('app.terms_internal','off',true); PERFORM set_config('app.trip_assisted_terms','',true);
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(bk,auth.uid(),'reaceptacion_solicitada',jsonb_build_object(
  'reservation_id',r.id,'reason',trim(p_reason),'version_anterior',r.terminos_version_aceptada,'aceptada_anterior_at',r.terminos_aceptados_at,
  'paquete_actual',r.package_nombre_snapshot,'precio_actual',r.amount_total,'enlace_vence',exp,'aceptacion_anterior_conservada',true));
 INSERT INTO public.reservation_status_history(reservation_id,old_reservation_status,new_reservation_status,old_payment_status,new_payment_status,changed_by,changed_by_role,note)
  VALUES(r.id,r.reservation_status,r.reservation_status,r.payment_status,r.payment_status,auth.uid(),'admin','Nueva aceptación de condiciones solicitada al participante: '||trim(p_reason));
 RETURN jsonb_build_object('ok',true,'token',t,'expires_at',exp);
END $function$;
REVOKE ALL ON FUNCTION public.admin_request_trip_assisted_terms(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_request_trip_assisted_terms(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public._trip_assisted_accept_terms(p_reservation_id uuid, p_version text, p_canal text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; bk uuid; t jsonb; shown jsonb; snap jsonb; v_at timestamptz:=now();
BEGIN
 SELECT * INTO r FROM public.event_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 IF NOT r.terminos_pendientes THEN RAISE EXCEPTION 'Esta reserva no tiene condiciones pendientes'; END IF;
 IF r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','rechazada') THEN RAISE EXCEPTION 'No se aceptan condiciones de una reserva cancelada'; END IF;
 SELECT booking_id INTO bk FROM public.trip_assisted_reservations WHERE reservation_id=r.id;
 IF bk IS NULL THEN RAISE EXCEPTION 'Reserva fuera del circuito de inscripción asistida'; END IF;
 t:=public._trip_assisted_terms(r.event_id); shown:=public._trip_assisted_terms_view(r.id);
 IF shown IS NULL THEN RAISE EXCEPTION 'El viaje no tiene condiciones cargadas'; END IF;
 IF p_version IS DISTINCT FROM t->>'version' THEN RAISE EXCEPTION 'Las condiciones se actualizaron. Recargá la página para leer la versión vigente.'; END IF;
 snap:=(t-'history')||jsonb_build_object('booking_id',bk,'participant',r.terminos_snapshot->'participant','accepted_contact',r.external_email,
  'accepted_at',v_at,'accepted_user_id',auth.uid(),'channel',CASE WHEN p_canal='enlace' THEN 'enlace_reaceptacion' ELSE 'sesion_reaceptacion' END,
  'identity_verified',r.alumno_id IS NOT NULL,'package_id',r.package_id,'package',r.package_nombre_snapshot,'price',r.amount_total,'currency',r.currency_snapshot,
  'plan',r.payment_plan_snapshot,'shown',shown,
  'previous_acceptances',coalesce(r.terminos_snapshot->'previous_acceptances','[]'::jsonb)||jsonb_build_array(coalesce(r.terminos_snapshot,'{}'::jsonb)-'previous_acceptances'));
 PERFORM set_config('app.terms_internal','on',true); PERFORM set_config('app.trip_assisted_terms',r.id::text,true);
 UPDATE public.event_reservations SET accepted_terms=true,terminos_aceptados_at=v_at,terminos_version_aceptada=t->>'version',terminos_snapshot=snap,
  terminos_pendientes=false,terminos_token=NULL,terminos_token_expires_at=NULL,updated_at=v_at WHERE id=r.id;
 PERFORM set_config('app.terms_internal','off',true); PERFORM set_config('app.trip_assisted_terms','',true);
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(bk,auth.uid(),'condiciones_reaceptadas',jsonb_build_object(
  'reservation_id',r.id,'version',t->>'version','version_anterior',r.terminos_version_aceptada,'paquete',r.package_nombre_snapshot,'precio',r.amount_total,'canal',p_canal));
 INSERT INTO public.reservation_status_history(reservation_id,old_reservation_status,new_reservation_status,old_payment_status,new_payment_status,changed_by,changed_by_role,note)
  VALUES(r.id,r.reservation_status,r.reservation_status,r.payment_status,r.payment_status,auth.uid(),CASE WHEN p_canal='enlace' THEN 'participante_enlace' ELSE 'alumno' END,
   'Condiciones aceptadas nuevamente por el participante (versión '||(t->>'version')||', '||r.package_nombre_snapshot||')');
 RETURN jsonb_build_object('ok',true,'aceptado_at',v_at,'version',t->>'version');
END $function$;
REVOKE ALL ON FUNCTION public._trip_assisted_accept_terms(uuid,text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public._accept_reservation_terms(p_reservation_id uuid, p_version text, p_canal text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; snap jsonb; v_at timestamptz := now();
BEGIN
  SELECT * INTO r FROM public.event_reservations WHERE id = p_reservation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
  IF NOT r.terminos_pendientes THEN RAISE EXCEPTION 'Esta reserva no tiene condiciones pendientes'; END IF;
  -- Reservas de inscripción asistida: sus condiciones son las de la inscripción, no el reglamento genérico.
  IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=r.id) THEN RETURN public._trip_assisted_accept_terms(r.id,p_version,p_canal); END IF;
  snap := public.event_terms_snapshot(r.event_id);
  IF snap IS NULL THEN RAISE EXCEPTION 'El viaje no tiene condiciones cargadas'; END IF;
  IF p_version IS DISTINCT FROM snap->>'version' THEN
    RAISE EXCEPTION 'Las condiciones se actualizaron. Recargá la página para leer la versión vigente.';
  END IF;
  snap := snap || jsonb_build_object('aceptado_at', v_at, 'canal', p_canal, 'aceptado_por_user_id', auth.uid());
  PERFORM set_config('app.terms_internal', 'on', true);
  UPDATE public.event_reservations SET accepted_terms = true, terminos_aceptados_at = v_at,
    terminos_version_aceptada = snap->>'version', terminos_snapshot = snap,
    terminos_pendientes = false, terminos_token = NULL, terminos_token_expires_at = NULL, updated_at = v_at
  WHERE id = p_reservation_id;
  PERFORM set_config('app.terms_internal', 'off', true);
  INSERT INTO public.reservation_status_history (reservation_id, old_reservation_status, new_reservation_status,
    old_payment_status, new_payment_status, changed_by, changed_by_role, note)
  VALUES (r.id, r.reservation_status, r.reservation_status, r.payment_status, r.payment_status, auth.uid(),
    CASE WHEN p_canal = 'enlace' THEN 'participante_enlace' ELSE 'alumno' END,
    'Condiciones aceptadas (versión ' || (snap->>'version') || ')');
  RETURN jsonb_build_object('ok', true, 'aceptado_at', v_at, 'version', snap->>'version');
END $function$;

CREATE OR REPLACE FUNCTION public.get_reservation_terms_by_token(p_token text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE r record; ev record; nombre text; shown jsonb; BEGIN IF p_token IS NULL OR length(p_token)<32 THEN RETURN jsonb_build_object('status','invalido'); END IF; SELECT * INTO r FROM public.event_reservations WHERE terminos_token=p_token; IF NOT FOUND THEN RETURN jsonb_build_object('status','invalido'); END IF;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=r.id) THEN
  IF NOT r.terminos_pendientes OR r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','rechazada') THEN RETURN jsonb_build_object('status','invalido'); END IF;
  IF r.terminos_token_expires_at IS NULL OR r.terminos_token_expires_at<now() THEN RETURN jsonb_build_object('status','expirado'); END IF;
  shown:=public._trip_assisted_terms_view(r.id);
  IF shown IS NULL THEN RETURN jsonb_build_object('status','invalido'); END IF;
  SELECT title,date,end_date INTO ev FROM public.events WHERE id=r.event_id;
  RETURN jsonb_build_object('status','pendiente','event_title',ev.title,'event_date',ev.date,'event_end_date',ev.end_date,'package',r.package_nombre_snapshot,'nombre',split_part(coalesce(r.external_first_name,''),' ',1),'terms',shown);
 END IF;
 IF EXISTS(SELECT 1 FROM public.trip_capacity_events WHERE event_id=r.event_id) THEN RETURN public.get_trip_native_checkout_by_terms_token(p_token); END IF; IF r.terminos_token_expires_at IS NULL OR r.terminos_token_expires_at<now() THEN RETURN jsonb_build_object('status','expirado'); END IF; SELECT title,date,end_date INTO ev FROM public.events WHERE id=r.event_id; SELECT coalesce(a.nombre,r.external_first_name) INTO nombre FROM (SELECT 1) x LEFT JOIN public.alumnos a ON a.id=r.alumno_id; RETURN jsonb_build_object('status','pendiente','event_title',ev.title,'event_date',ev.date,'event_end_date',ev.end_date,'package',r.package_nombre_snapshot,'nombre',split_part(coalesce(nombre,r.external_first_name,''),' ',1),'terms',public.event_terms_snapshot(r.event_id)); END $function$;

-- Reapertura desde el panel: Administración registra una autorización individual de un solo uso con motivo y la consume en el mismo acto
-- por el circuito _trip_assisted_reopen_paid (cancelada por vigencia vencida, con pago validado, cupo real, vuelve a pendiente de pago).
CREATE OR REPLACE FUNCTION public.admin_reopen_trip_assisted_reservation(p_reservation_id uuid, p_reason text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE bk uuid; who text; res jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 IF length(trim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'Indicá el motivo de la reapertura (mínimo 10 caracteres)'; END IF;
 SELECT booking_id INTO bk FROM public.trip_assisted_reservations WHERE reservation_id=p_reservation_id;
 IF bk IS NULL THEN RAISE EXCEPTION 'La reserva no pertenece al circuito de inscripción asistida'; END IF;
 PERFORM 1 FROM public.trip_assisted_bookings WHERE id=bk FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.reservation_payments p JOIN public.trip_assisted_reservations l ON l.reservation_id=p.reservation_id WHERE l.booking_id=bk AND p.status='validado' AND p.anulado_at IS NULL) THEN
  RAISE EXCEPTION 'La reapertura desde el panel requiere un pago validado en la reserva'; END IF;
 SELECT coalesce(email,auth.uid()::text) INTO who FROM auth.users WHERE id=auth.uid();
 INSERT INTO public.trip_assisted_reopen_authorizations AS a(booking_id,authority,reason)
  VALUES(bk,'Administración · '||coalesce(who,auth.uid()::text)||' · '||to_char(now() AT TIME ZONE 'America/Argentina/Buenos_Aires','DD/MM/YYYY HH24:MI'),trim(p_reason))
  ON CONFLICT(booking_id) DO UPDATE SET audit=jsonb_build_object('autorizacion_anterior',to_jsonb(a)-'audit'),authority=excluded.authority,reason=excluded.reason,
   authorized_at=now(),used_at=NULL,previous_cancelled_at=NULL,previous_expires_at=NULL,new_expires_at=NULL;
 res:=public._trip_assisted_reopen_paid(bk);
 RETURN res||jsonb_build_object('reservation_id',p_reservation_id);
END $function$;
REVOKE ALL ON FUNCTION public.admin_reopen_trip_assisted_reservation(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reopen_trip_assisted_reservation(uuid,text) TO authenticated;

-- >>> DATA + pruebas revertidas: orden explícita de Scarlett Tayná (22/12/2026), únicamente la reserva de Pablo Terrile.
DO $do$
DECLARE
 v_res constant uuid:='e8f61ef6-f81e-4290-ba6b-4ca27e32fcad';
 v_bk constant uuid:='e1ff3a63-900b-400a-b56a-114ef14517af';
 v_admin constant uuid:='0d70cac6-b7ff-4041-a90e-d40614f39622';
 v_pool constant uuid:='07180718-2027-4027-8027-000000000039';
 v_ver constant text:='san-luis-eventos-viajes-v3';
 h_res text; h_res2 text; h_inst text; h_inst2 text; h_mine text; h_mine2 text; n_cash integer; n_notif integer; r record; j jsonb; tok text; failed boolean; cap integer; prev_exp timestamptz;
BEGIN
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,'|' ORDER BY x.id),'')) INTO h_res FROM public.event_reservations x JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT md5(coalesce(string_agg(to_jsonb(i)::text,'|' ORDER BY i.id),'')) INTO h_inst FROM public.reservation_installments i JOIN public.event_reservations x ON x.id=i.reservation_id JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT md5((SELECT coalesce(string_agg(to_jsonb(i)::text,'|' ORDER BY i.id),'') FROM public.reservation_installments i WHERE i.reservation_id=v_res)||(SELECT coalesce(string_agg(to_jsonb(p)::text,'|' ORDER BY p.id),'') FROM public.reservation_payments p WHERE p.reservation_id=v_res)) INTO h_mine;
 SELECT count(*) INTO n_cash FROM public.cash_box_manual_movements; SELECT count(*) INTO n_notif FROM public.admin_notification_events;
 SELECT * INTO r FROM public.event_reservations WHERE id=v_res;
 IF r.reservation_status<>'pendiente_pago' OR r.amount_paid<>408030 OR r.terminos_pendientes OR (SELECT count(*) FROM public.reservation_payments WHERE reservation_id=v_res)<>1 THEN RAISE EXCEPTION 'Estado inicial distinto del verificado'; END IF;

 -- PRUEBA A (revertida): nueva aceptación por enlace, sin aceptar por el participante.
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',v_admin::text,true); PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
  j:=public.admin_request_trip_assisted_terms(v_res,'Prueba interna revertida de re-aceptación'); tok:=j->>'token';
  IF (public.admin_request_trip_assisted_terms(v_res,'Prueba interna revertida de re-aceptación')->>'token')<>tok THEN RAISE EXCEPTION 'A: el pedido no es idempotente'; END IF;
  PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','',true);
  j:=public.get_reservation_terms_by_token(tok);
  IF j->>'status'<>'pendiente' OR j->'terms'->>'version'<>v_ver OR length(j->'terms'->>'reglamento_texto')<1000 OR j->'terms'->>'politica_pagos' NOT LIKE '%Habitación individual%2.480.000%744.000%' THEN RAISE EXCEPTION 'A: vista de condiciones inesperada: %',left(j::text,600); END IF;
  failed:=false; BEGIN PERFORM public.accept_reservation_terms_by_token(tok,'otra-version'); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'A: aceptó una versión distinta'; END IF;
  PERFORM public.accept_reservation_terms_by_token(tok,v_ver);
  SELECT * INTO r FROM public.event_reservations WHERE id=v_res;
  IF r.terminos_pendientes OR NOT r.accepted_terms OR r.terminos_version_aceptada<>v_ver OR r.terminos_token IS NOT NULL OR r.reservation_status<>'pendiente_pago' OR r.confirmed_at IS NOT NULL OR r.amount_paid<>408030
   OR r.terminos_snapshot->'previous_acceptances'->0->>'version'<>'san-luis-asistida-20261129-v2' OR r.terminos_snapshot->>'package'<>'Camp completo · Habitación individual' OR (r.terminos_snapshot->>'price')::numeric<>2480000
   THEN RAISE EXCEPTION 'A: aceptación inesperada'; END IF;
  IF public.get_reservation_terms_by_token(tok)->>'status'<>'invalido' THEN RAISE EXCEPTION 'A: el enlace siguió vigente tras aceptar'; END IF;
  RAISE EXCEPTION 'TEST_ROLLBACK';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'TEST_ROLLBACK' THEN RAISE; END IF;
 END;

 -- PRUEBA B (revertida): cancelación por vigencia simulada y reapertura desde el panel.
 BEGIN
  cap:=(public.get_trip_request_capacity(r.event_id,r.package_id)->>'remaining')::integer;
  PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','',true);
  UPDATE public.trip_assisted_bookings SET expires_at=now()-interval '1 hour' WHERE id=v_bk;
  PERFORM set_config('app.trip_assisted',v_bk::text,true);
  UPDATE public.event_reservations SET reservation_status='cancelada',estado='cancelada',cancelled_at=now(),updated_at=now() WHERE id=v_res;
  PERFORM set_config('app.trip_assisted','',true);
  INSERT INTO public.trip_assisted_history(booking_id,action,details) VALUES(v_bk,'vigencia_vencida',jsonb_build_object('prueba',true));
  failed:=false; BEGIN PERFORM public.admin_reopen_trip_assisted_reservation(v_res,'Prueba interna revertida de reapertura'); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'B: reabrió sin sesión de Administración'; END IF;
  PERFORM set_config('request.jwt.claim.sub',v_admin::text,true); PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
  failed:=false; BEGIN PERFORM public.admin_reopen_trip_assisted_reservation(v_res,'corto'); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'B: reabrió sin motivo'; END IF;
  j:=public.admin_reopen_trip_assisted_reservation(v_res,'Prueba interna revertida de reapertura');
  SELECT * INTO r FROM public.event_reservations WHERE id=v_res;
  SELECT md5((SELECT coalesce(string_agg(to_jsonb(i)::text,'|' ORDER BY i.id),'') FROM public.reservation_installments i WHERE i.reservation_id=v_res)||(SELECT coalesce(string_agg(to_jsonb(p)::text,'|' ORDER BY p.id),'') FROM public.reservation_payments p WHERE p.reservation_id=v_res)) INTO h_mine2;
  IF r.reservation_status<>'pendiente_pago' OR r.cancelled_at IS NOT NULL OR r.confirmed_at IS NOT NULL OR r.amount_paid<>408030 OR h_mine2<>h_mine
   OR (SELECT expires_at FROM public.trip_assisted_bookings WHERE id=v_bk)<>'infinity'::timestamptz
   OR (SELECT used_at FROM public.trip_assisted_reopen_authorizations WHERE booking_id=v_bk) IS NULL
   OR (public.get_trip_request_capacity(r.event_id,r.package_id)->>'remaining')::integer<>cap THEN RAISE EXCEPTION 'B: reapertura inesperada: %',j; END IF;
  failed:=false; BEGIN PERFORM public.admin_reopen_trip_assisted_reservation(v_res,'Prueba interna revertida de reapertura'); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'B: reabrió una reserva vigente'; END IF;
  RAISE EXCEPTION 'TEST_ROLLBACK';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'TEST_ROLLBACK' THEN RAISE; END IF;
 END;

 -- DATOS REALES
 SELECT expires_at INTO prev_exp FROM public.trip_assisted_bookings WHERE id=v_bk FOR UPDATE;
 UPDATE public.trip_assisted_bookings SET expires_at='infinity' WHERE id=v_bk;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(v_bk,v_admin,'retencion_sin_vencimiento',jsonb_build_object('reservation_id',v_res,'previous_expires_at',prev_exp,'new_expires_at','infinity',
  'authority','Orden explícita de Scarlett Tayná · 22/12/2026','nota','La reapertura del 22/12 fijó 48 h por error: el viaje opera sin vencimiento automático, como el resto de sus reservas vigentes. Individual 03 queda retenida 18–24/01 hasta resolución; sigue pendiente de pago.'));
 PERFORM set_config('request.jwt.claim.sub',v_admin::text,true); PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
 PERFORM public.admin_request_trip_assisted_terms(v_res,'Cambio de Cabaña a Habitación individual (22/12/2026): Pablo debe aceptar las condiciones vigentes con el paquete y precio nuevos. Orden de Scarlett Tayná.');
 PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','',true);

 SELECT * INTO r FROM public.event_reservations WHERE id=v_res;
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,'|' ORDER BY x.id),'')) INTO h_res2 FROM public.event_reservations x JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT md5(coalesce(string_agg(to_jsonb(i)::text,'|' ORDER BY i.id),'')) INTO h_inst2 FROM public.reservation_installments i JOIN public.event_reservations x ON x.id=i.reservation_id JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT md5((SELECT coalesce(string_agg(to_jsonb(i)::text,'|' ORDER BY i.id),'') FROM public.reservation_installments i WHERE i.reservation_id=v_res)||(SELECT coalesce(string_agg(to_jsonb(p)::text,'|' ORDER BY p.id),'') FROM public.reservation_payments p WHERE p.reservation_id=v_res)) INTO h_mine2;
 IF h_res2<>h_res OR h_inst2<>h_inst OR h_mine2<>h_mine OR (SELECT count(*) FROM public.cash_box_manual_movements)<>n_cash OR (SELECT count(*) FROM public.admin_notification_events)<>n_notif
  OR r.reservation_status<>'pendiente_pago' OR r.confirmed_at IS NOT NULL OR NOT r.terminos_pendientes OR r.terminos_token IS NULL OR r.terminos_version_aceptada<>'san-luis-asistida-20261129-v2' OR r.amount_paid<>408030
  OR NOT EXISTS(SELECT 1 FROM public.event_room_assignments WHERE reservation_id=v_res AND room_id='e162fed1-0a0d-4911-965e-478a6cfd2b63')
  THEN RAISE EXCEPTION 'Resultado final inesperado'; END IF;
END $do$;
