CREATE OR REPLACE FUNCTION public._trip_native_flow_reservation_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE paid numeric; is_admin boolean:=auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
BEGIN
 PERFORM 1 FROM public.trip_capacity_pools p JOIN public.trip_capacity_events e ON e.pool_id=p.id WHERE e.event_id=OLD.event_id FOR UPDATE OF p;
 IF (NEW.created_by,NEW.event_id,NEW.package_id,CASE WHEN public._trip_assisted_identity_link_allowed(NEW,OLD) THEN OLD.alumno_id ELSE NEW.alumno_id END,NEW.external_participant_id,NEW.external_email,NEW.external_first_name,NEW.external_last_name,NEW.price_snapshot,NEW.currency_snapshot,NEW.moneda,NEW.payment_plan_id,NEW.accepted_terms,NEW.terminos_pendientes,NEW.terminos_snapshot,NEW.terminos_aceptados_at,NEW.terminos_version_aceptada)
  IS DISTINCT FROM (OLD.created_by,OLD.event_id,OLD.package_id,OLD.alumno_id,OLD.external_participant_id,OLD.external_email,OLD.external_first_name,OLD.external_last_name,OLD.price_snapshot,OLD.currency_snapshot,OLD.moneda,OLD.payment_plan_id,OLD.accepted_terms,OLD.terminos_pendientes,OLD.terminos_snapshot,OLD.terminos_aceptados_at,OLD.terminos_version_aceptada)
  THEN RAISE EXCEPTION 'Identidad, paquete, moneda, plan y condiciones aceptadas se conservan: requieren corrección auditada'; END IF;
 IF (OLD.cancelled_at IS NOT NULL OR OLD.reservation_status IN ('cancelada','rechazada')) AND (NEW.cancelled_at,NEW.reservation_status) IS DISTINCT FROM (OLD.cancelled_at,OLD.reservation_status) THEN RAISE EXCEPTION 'No se reactiva una reserva cancelada'; END IF;
 SELECT coalesce(sum(coalesce(equivalent_amount_event_currency,amount)),0) INTO paid FROM public.reservation_payments WHERE reservation_id=NEW.id AND status='validado' AND anulado_at IS NULL;
 IF coalesce(NEW.amount_paid,0)>coalesce(OLD.amount_paid,0) AND coalesce(NEW.amount_paid,0)>paid+0.01 THEN RAISE EXCEPTION 'El importe pagado debe corresponder a pagos acreditados de esta reserva'; END IF;
 IF NEW.reservation_status IN ('confirmada','reserva_confirmada') AND coalesce(OLD.reservation_status,'') NOT IN ('confirmada','reserva_confirmada') AND paid<=0 AND NOT is_admin THEN RAISE EXCEPTION 'La reserva se confirma con un pago acreditado o por decisión de Administración'; END IF;
 RETURN NEW;
END $function$;