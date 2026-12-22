-- Reapertura administrativa de reservas asistidas canceladas por vigencia cuando ya existe dinero acreditado.
-- Causa: en viajes con circuito estándar (native_flow) el guard rechazaba toda reactivación, incluso la autorizada individualmente,
-- y la reapertura existente solo cubría reservas sin pagos. No se relajan RLS ni reglas generales: sigue exigiendo
-- autorización individual de un solo uso, Administración, cupo real y registro en historial.
CREATE OR REPLACE FUNCTION public._trip_native_flow_reservation_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE paid numeric; is_admin boolean:=auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())); pc boolean:=false; reopen boolean:=false;
BEGIN
 PERFORM 1 FROM public.trip_capacity_pools p JOIN public.trip_capacity_events e ON e.pool_id=p.id WHERE e.event_id=OLD.event_id FOR UPDATE OF p;
 -- Cambio de paquete: solo dentro de apply_package_change (marca transaccional de la propia reserva), por Administración,
 -- hacia un paquete activo del mismo viaje e inventario, misma moneda y plan del paquete destino.
 pc:=is_admin AND current_setting('app.trip_package_change',true) IS NOT DISTINCT FROM OLD.id::text
  AND EXISTS(SELECT 1 FROM public.event_packages p JOIN public.trip_capacity_packages m ON m.package_id=p.id JOIN public.trip_capacity_events e ON e.pool_id=m.pool_id AND e.event_id=OLD.event_id WHERE p.id=NEW.package_id AND p.event_id=OLD.event_id AND p.activo)
  AND (NEW.payment_plan_id IS NOT DISTINCT FROM OLD.payment_plan_id OR EXISTS(SELECT 1 FROM public.event_package_payment_plans pl WHERE pl.id=NEW.payment_plan_id AND pl.package_id=NEW.package_id AND pl.activo));
 IF (NEW.created_by,NEW.event_id,CASE WHEN pc THEN OLD.package_id ELSE NEW.package_id END,CASE WHEN public._trip_assisted_identity_link_allowed(NEW,OLD) THEN OLD.alumno_id ELSE NEW.alumno_id END,NEW.external_participant_id,NEW.external_email,NEW.external_first_name,NEW.external_last_name,CASE WHEN pc THEN OLD.price_snapshot ELSE NEW.price_snapshot END,NEW.currency_snapshot,NEW.moneda,CASE WHEN pc THEN OLD.payment_plan_id ELSE NEW.payment_plan_id END,NEW.accepted_terms,NEW.terminos_pendientes,NEW.terminos_snapshot,NEW.terminos_aceptados_at,NEW.terminos_version_aceptada)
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
DECLARE b record; au record; c record; n integer; cnt integer; cap_before integer; cap_after integer; prev_cancel timestamptz; new_exp timestamptz; hours integer; enabled boolean; paid numeric; last_action text;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 SELECT assisted_validity_hours,assisted_sale_enabled INTO hours,enabled FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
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
 new_exp:=now()+make_interval(hours=>hours);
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

-- >>> DATA: orden explícita de Scarlett Tayná (21/12/2026), únicamente la reserva de Pablo Terrile.
DO $do$
DECLARE
 v_res constant uuid:='e8f61ef6-f81e-4290-ba6b-4ca27e32fcad';
 v_bk constant uuid:='e1ff3a63-900b-400a-b56a-114ef14517af';
 v_pkg constant uuid:='02ce40fb-9c74-4a97-a820-d1978db5cd26';
 v_room constant uuid:='e162fed1-0a0d-4911-965e-478a6cfd2b63';
 v_admin constant uuid:='0d70cac6-b7ff-4041-a90e-d40614f39622';
 v_pool constant uuid:='07180718-2027-4027-8027-000000000039';
 r record; prev jsonb; h_res text; h_res2 text; h_inst text; h_inst2 text; n_cash integer; n_cash2 integer; n_notif integer; n_notif2 integer; out jsonb; before_inst jsonb; n_upd integer; plan_calc jsonb;
BEGIN
 PERFORM set_config('request.jwt.claim.sub',v_admin::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
 IF auth.uid() IS DISTINCT FROM v_admin OR NOT public.is_super_admin(v_admin) THEN RAISE EXCEPTION 'Contexto administrativo no disponible'; END IF;
 SELECT * INTO r FROM public.event_reservations WHERE id=v_res FOR UPDATE;
 IF r.reservation_status<>'cancelada' OR r.amount_paid<>408030 OR (SELECT count(*) FROM public.reservation_payments WHERE reservation_id=v_res)<>1 THEN RAISE EXCEPTION 'Estado inicial distinto del verificado'; END IF;
 IF EXISTS(SELECT 1 FROM public.event_room_assignments WHERE room_id=v_room) OR EXISTS(SELECT 1 FROM public.event_rooms WHERE id=v_room AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'La unidad individual 03 no está libre'; END IF;
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,'|' ORDER BY x.id),'')) INTO h_res FROM public.event_reservations x JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT md5(coalesce(string_agg(to_jsonb(i)::text,'|' ORDER BY i.id),'')) INTO h_inst FROM public.reservation_installments i JOIN public.event_reservations x ON x.id=i.reservation_id JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT count(*) INTO n_cash FROM public.cash_box_manual_movements;
 SELECT count(*) INTO n_notif FROM public.admin_notification_events;

 UPDATE public.trip_assisted_reopen_authorizations a SET
  audit=jsonb_build_object('autorizacion_anterior',to_jsonb(a)),
  authority='Orden explícita de Scarlett Tayná · 21/12/2026',
  reason='Reactivar la reserva original cancelada por vigencia vencida: seña parcial USD 250 en efectivo ya validada; pasa a habitación individual',
  authorized_at=now(),used_at=NULL,previous_cancelled_at=NULL,previous_expires_at=NULL,new_expires_at=NULL
  WHERE booking_id=v_bk AND used_at IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Autorización previa no encontrada'; END IF;
 PERFORM public._trip_assisted_reopen_paid(v_bk);

 prev:=public.preview_package_change(v_res,v_pkg,NULL,NULL);
 IF prev->>'status'='no_posible' OR (prev->'package_nuevo'->>'precio_aplicable')::numeric IS DISTINCT FROM 2480000 THEN RAISE EXCEPTION 'Cambio de paquete no aplicable: %',prev; END IF;
 PERFORM public.apply_package_change(v_res,v_pkg,prev->>'revalidation_token',NULL,false,'Cambio a habitación individual por orden de Scarlett Tayná (21/12/2026), tarifa Etapa 1 vigente',NULL);
 PERFORM public.admin_assign_shared_trip_room(v_res,v_room,'Unidad individual 03 provisional, libre 18–24/01; orden de Scarlett Tayná 21/12/2026');
 -- Cuotas según el plan 30/35/35 vigente del paquete destino, calculado con la función del sistema a la fecha original de la reserva, conservando el pago validado en la seña.
 SELECT * INTO r FROM public.event_reservations WHERE id=v_res;
 plan_calc:=public.build_payment_plan_snapshot(r.payment_plan_id,r.amount_total,(r.payment_plan_snapshot->>'fecha_reserva')::date)->'calculated';
 before_inst:=(SELECT jsonb_agg(jsonb_build_array(i.installment_number,i.amount,i.due_date,i.status,i.paid_amount) ORDER BY i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=v_res);
 IF (SELECT jsonb_agg(jsonb_build_array((x->>'numero')::int,(x->>'monto')::numeric) ORDER BY (x->>'numero')::int) FROM jsonb_array_elements(plan_calc->'installments') x)
   IS DISTINCT FROM '[[0,744000],[1,868000],[2,868000]]'::jsonb THEN RAISE EXCEPTION 'Plan del paquete destino distinto del esperado: %',plan_calc; END IF;
 UPDATE public.reservation_installments i SET amount=(x->>'monto')::numeric,monto_original=(x->>'monto')::numeric,
   balance_due=(x->>'monto')::numeric-coalesce(i.paid_amount,0),saldo_pendiente=(x->>'monto')::numeric-coalesce(i.paid_amount,0),updated_at=now()
  FROM jsonb_array_elements(plan_calc->'installments') x
  WHERE i.reservation_id=v_res AND i.installment_number=(x->>'numero')::int AND i.due_date=(x->>'due_date')::date;
 GET DIAGNOSTICS n_upd=ROW_COUNT;
 IF n_upd<>3 THEN RAISE EXCEPTION 'Las cuotas no coinciden en número y fecha con el plan (%)',n_upd; END IF;
 PERFORM public.recalculate_reservation_payment_totals(v_res);
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(v_bk,v_admin,'cuotas_alineadas_plan',jsonb_build_object('reservation_id',v_res,'antes',before_inst,
  'despues',(SELECT jsonb_agg(jsonb_build_array(i.installment_number,i.amount,i.due_date,i.status,i.paid_amount) ORDER BY i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=v_res),
  'nota','Tras el cambio de paquete las cuotas se alinean al plan 30/35/35 del paquete individual; el efectivo validado queda imputado a la seña. Orden de Scarlett Tayná 21/12/2026'));
 PERFORM set_config('request.jwt.claim.sub','',true);
 PERFORM set_config('request.jwt.claims','',true);

 SELECT * INTO r FROM public.event_reservations WHERE id=v_res;
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,'|' ORDER BY x.id),'')) INTO h_res2 FROM public.event_reservations x JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT md5(coalesce(string_agg(to_jsonb(i)::text,'|' ORDER BY i.id),'')) INTO h_inst2 FROM public.reservation_installments i JOIN public.event_reservations x ON x.id=i.reservation_id JOIN public.trip_capacity_events e ON e.event_id=x.event_id WHERE e.pool_id=v_pool AND x.id<>v_res;
 SELECT count(*) INTO n_cash2 FROM public.cash_box_manual_movements;
 SELECT count(*) INTO n_notif2 FROM public.admin_notification_events;
 out:=jsonb_build_object('st',r.reservation_status,'estado',r.estado,'pay',r.payment_status,'pkg',r.package_nombre_snapshot,'total',r.amount_total,'paid',r.amount_paid,'bal',r.balance_due,'plan',r.payment_plan_id,'conf',r.confirmed_at,'next',r.next_due_date,
  'inst',(SELECT jsonb_agg(jsonb_build_array(i.installment_number,i.installment_type,i.amount,i.due_date,i.status,i.paid_amount,i.balance_due,i.saldo_pendiente,i.monto_original,i.monto_pagado) ORDER BY i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=v_res),
  'pays',(SELECT jsonb_agg(jsonb_build_array(p.amount,p.original_amount,p.original_currency,p.status,p.installment_id)) FROM public.reservation_payments p WHERE p.reservation_id=v_res),
  'adj',(SELECT jsonb_agg(jsonb_build_array(a.tipo,a.monto_original,a.monto_disponible)) FROM public.reservation_financial_adjustments a WHERE a.reservation_id=v_res),
  'notif',n_notif2-n_notif);
 IF h_res2<>h_res OR h_inst2<>h_inst THEN RAISE EXCEPTION 'Se modificaron otras reservas: %',out; END IF;
 IF n_cash2<>n_cash THEN RAISE EXCEPTION 'Se modificó la caja: %',out; END IF;
 IF r.cancelled_at IS NOT NULL OR r.package_id<>v_pkg OR r.amount_total<>2480000 OR r.amount_paid<>408030 OR r.balance_due<>2071970
  OR (SELECT count(*) FROM public.reservation_payments WHERE reservation_id=v_res)<>1
  OR (SELECT sum(amount) FROM public.reservation_installments WHERE reservation_id=v_res)<>2480000
  OR (SELECT sum(coalesce(paid_amount,0)) FROM public.reservation_installments WHERE reservation_id=v_res)<>408030
  OR NOT EXISTS(SELECT 1 FROM public.event_room_assignments WHERE reservation_id=v_res AND room_id=v_room)
  OR (SELECT jsonb_agg(i.amount ORDER BY i.installment_number) FROM public.reservation_installments i WHERE i.reservation_id=v_res)<>'[744000,868000,868000]'::jsonb
  OR n_notif2<>n_notif THEN RAISE EXCEPTION 'Resultado inesperado: %',out; END IF;
END $do$;
