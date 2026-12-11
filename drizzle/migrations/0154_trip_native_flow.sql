-- Opción B: los viajes de un grupo de cupo compartido pueden usar el circuito nativo de
-- pagos, cuotas, extras y cuenta corriente (el mismo de Training Camp San Luis 2026).
-- Apagado por defecto: sin efecto hasta admin_set_trip_native_flow(pool, true, nota).
-- Las funciones de guarda existentes NO se modifican: sus triggers reciben una condición WHEN.
ALTER TABLE public.trip_capacity_pools ADD COLUMN IF NOT EXISTS native_flow_enabled boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.trip_capacity_pools.native_flow_enabled IS 'Las reservas del grupo cobran por el circuito nativo de Eventos y Viajes; el alta sigue controlada por cupo compartido.';

CREATE OR REPLACE FUNCTION public._trip_native_flow_event(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
 SELECT coalesce((SELECT p.native_flow_enabled FROM public.trip_capacity_events e JOIN public.trip_capacity_pools p ON p.id=e.pool_id WHERE e.event_id=p_event_id),false) $f$;
CREATE OR REPLACE FUNCTION public._trip_native_flow_reservation(p_reservation_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
 SELECT coalesce((SELECT public._trip_native_flow_event(r.event_id) FROM public.event_reservations r WHERE r.id=p_reservation_id),false) $f$;
-- Reserva nacida en la venta asistida de un grupo con modo nativo activo.
CREATE OR REPLACE FUNCTION public._trip_native_flow_assisted(p_reservation_id uuid, p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
 SELECT public._trip_native_flow_event(p_event_id) AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=p_reservation_id) $f$;

-- Dato no sensible (un sí/no por viaje) para que las pantallas elijan el circuito.
CREATE OR REPLACE FUNCTION public.trip_native_flow_enabled(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT public._trip_native_flow_event(p_event_id) $f$;
REVOKE ALL ON FUNCTION public.trip_native_flow_enabled(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trip_native_flow_enabled(uuid) TO anon, authenticated, service_role;

-- Guarda de la reserva en modo nativo: conserva identidad, paquete, moneda, plan y condiciones
-- aceptadas; nunca reactiva; el dinero acreditado debe existir como pago validado.
CREATE OR REPLACE FUNCTION public._trip_native_flow_reservation_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE paid numeric; is_admin boolean:=auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()));
BEGIN
 PERFORM 1 FROM public.trip_capacity_pools p JOIN public.trip_capacity_events e ON e.pool_id=p.id WHERE e.event_id=OLD.event_id FOR UPDATE OF p;
 IF (NEW.created_by,NEW.event_id,NEW.package_id,CASE WHEN public._trip_assisted_identity_link_allowed(NEW,OLD) THEN OLD.alumno_id ELSE NEW.alumno_id END,NEW.external_participant_id,NEW.external_email,NEW.external_first_name,NEW.external_last_name,NEW.price_snapshot,NEW.currency_snapshot,NEW.moneda,NEW.payment_plan_id,NEW.accepted_terms,NEW.terminos_pendientes,NEW.terminos_snapshot,NEW.terminos_aceptados_at,NEW.terminos_version_aceptada)
  IS DISTINCT FROM (OLD.created_by,OLD.event_id,OLD.package_id,OLD.alumno_id,OLD.external_participant_id,OLD.external_email,OLD.external_first_name,OLD.external_last_name,OLD.price_snapshot,OLD.currency_snapshot,OLD.moneda,OLD.payment_plan_id,OLD.accepted_terms,OLD.terminos_pendientes,OLD.terminos_snapshot,OLD.terminos_aceptados_at,OLD.terminos_version_aceptada)
  THEN RAISE EXCEPTION 'Identidad, paquete, moneda, plan y condiciones aceptadas se conservan: requieren corrección auditada'; END IF;
 IF (OLD.cancelled_at IS NOT NULL OR OLD.reservation_status IN ('cancelada','rechazada')) AND (NEW.cancelled_at,NEW.reservation_status) IS DISTINCT FROM (OLD.cancelled_at,OLD.reservation_status) THEN RAISE EXCEPTION 'No se reactiva una reserva cancelada'; END IF;
 SELECT coalesce(sum(coalesce(equivalent_amount_event_currency,amount)),0) INTO paid FROM public.reservation_payments WHERE reservation_id=NEW.id AND status='validado' AND anulado_at IS NULL;
 IF coalesce(NEW.amount_paid,0)>coalesce(OLD.amount_paid,0) AND coalesce(NEW.amount_paid,0)>paid+0.01 THEN RAISE EXCEPTION 'El importe pagado debe corresponder a pagos acreditados de esta reserva'; END IF;
 IF NEW.reservation_status='confirmada' AND OLD.reservation_status IS DISTINCT FROM 'confirmada' AND paid<=0 AND NOT is_admin THEN RAISE EXCEPTION 'La reserva se confirma con un pago acreditado o por decisión de Administración'; END IF;
 RETURN NEW;
END $f$;

-- Pagos y cuotas en modo nativo: no se mueven entre reservas ni se borran cuotas con pagos.
CREATE OR REPLACE FUNCTION public._trip_native_flow_payment_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN IF OLD.reservation_id IS DISTINCT FROM NEW.reservation_id THEN RAISE EXCEPTION 'No se mueve un pago entre reservas'; END IF; RETURN NEW; END $f$;
CREATE OR REPLACE FUNCTION public._trip_native_flow_installment_delete_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN IF coalesce(OLD.paid_amount,0)>0 THEN RAISE EXCEPTION 'No se borra una cuota con pagos imputados'; END IF; RETURN OLD; END $f$;

-- Sin vencimiento de 48 horas mientras el modo nativo está activo.
CREATE OR REPLACE FUNCTION public._trip_native_flow_booking_expiry() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN IF (SELECT native_flow_enabled FROM public.trip_capacity_pools WHERE id=NEW.pool_id) THEN NEW.expires_at:='infinity'; END IF; RETURN NEW; END $f$;
DROP TRIGGER IF EXISTS trip_native_flow_booking_expiry ON public.trip_assisted_bookings;
CREATE TRIGGER trip_native_flow_booking_expiry BEFORE INSERT ON public.trip_assisted_bookings FOR EACH ROW EXECUTE FUNCTION public._trip_native_flow_booking_expiry();

-- Intenciones de pago (enlaces de Mercado Pago).
DROP TRIGGER IF EXISTS aaa_trip_native_payment_intent_closed ON public.reservation_payment_intents;
CREATE TRIGGER aaa_trip_native_payment_intent_closed BEFORE INSERT OR UPDATE ON public.reservation_payment_intents FOR EACH ROW
 WHEN (NOT public._trip_native_flow_reservation(NEW.reservation_id)) EXECUTE FUNCTION public._trip_native_payment_intent_closed();

-- Pagos: el borrado sigue bloqueado por aaa_trip_assisted_payment_delete (sin cambios).
DROP TRIGGER IF EXISTS aaa_trip_native_payment_closed ON public.reservation_payments;
CREATE TRIGGER aaa_trip_native_payment_closed BEFORE INSERT OR UPDATE ON public.reservation_payments FOR EACH ROW
 WHEN (NOT public._trip_native_flow_reservation(NEW.reservation_id)) EXECUTE FUNCTION public._trip_native_payment_closed();
DROP TRIGGER IF EXISTS aaa_trip_native_flow_payment_guard ON public.reservation_payments;
CREATE TRIGGER aaa_trip_native_flow_payment_guard BEFORE UPDATE ON public.reservation_payments FOR EACH ROW
 WHEN (public._trip_native_flow_reservation(OLD.reservation_id)) EXECUTE FUNCTION public._trip_native_flow_payment_guard();

-- Cuotas.
DROP TRIGGER IF EXISTS aaa_trip_assisted_installment_guard ON public.reservation_installments;
CREATE TRIGGER aaa_trip_assisted_installment_guard BEFORE INSERT OR UPDATE ON public.reservation_installments FOR EACH ROW
 WHEN (NOT public._trip_native_flow_reservation(NEW.reservation_id)) EXECUTE FUNCTION public._trip_assisted_installment_guard();
DROP TRIGGER IF EXISTS aaa_trip_assisted_installment_guard_del ON public.reservation_installments;
CREATE TRIGGER aaa_trip_assisted_installment_guard_del BEFORE DELETE ON public.reservation_installments FOR EACH ROW
 WHEN (NOT public._trip_native_flow_reservation(OLD.reservation_id)) EXECUTE FUNCTION public._trip_assisted_installment_guard();
DROP TRIGGER IF EXISTS aaa_trip_native_flow_installment_delete ON public.reservation_installments;
CREATE TRIGGER aaa_trip_native_flow_installment_delete BEFORE DELETE ON public.reservation_installments FOR EACH ROW
 WHEN (public._trip_native_flow_reservation(OLD.reservation_id)) EXECUTE FUNCTION public._trip_native_flow_installment_delete_guard();

-- Reservas: alta y borrado conservan la guarda original; la edición de reservas asistidas
-- usa la guarda nativa solo con el modo activo.
DROP TRIGGER IF EXISTS zzzzz_trip_capacity_native_guard ON public.event_reservations;
CREATE TRIGGER zzzzz_trip_capacity_native_guard BEFORE INSERT OR DELETE ON public.event_reservations FOR EACH ROW EXECUTE FUNCTION public._trip_capacity_native_closed();
DROP TRIGGER IF EXISTS zzzzz_trip_capacity_native_guard_upd ON public.event_reservations;
CREATE TRIGGER zzzzz_trip_capacity_native_guard_upd BEFORE UPDATE ON public.event_reservations FOR EACH ROW
 WHEN (NOT public._trip_native_flow_assisted(OLD.id,OLD.event_id)) EXECUTE FUNCTION public._trip_capacity_native_closed();
DROP TRIGGER IF EXISTS zzzzz_trip_native_flow_guard ON public.event_reservations;
CREATE TRIGGER zzzzz_trip_native_flow_guard BEFORE UPDATE ON public.event_reservations FOR EACH ROW
 WHEN (public._trip_native_flow_assisted(OLD.id,OLD.event_id)) EXECUTE FUNCTION public._trip_native_flow_reservation_guard();

-- Activación / reversa por grupo, idempotente y con rastro en el historial de cada reserva.
CREATE OR REPLACE FUNCTION public.admin_set_trip_native_flow(p_pool_id uuid, p_enabled boolean, p_note text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE pool record; touched integer:=0; before jsonb; after jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_enabled IS NULL OR length(trim(coalesce(p_note,'')))<5 THEN RAISE EXCEPTION 'Indicá el motivo del cambio'; END IF;
 SELECT * INTO pool FROM public.trip_capacity_pools WHERE id=p_pool_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Grupo de cupo inexistente'; END IF;
 SELECT jsonb_build_object('reservas',count(*),'activas',count(*) FILTER(WHERE r.cancelled_at IS NULL),'total',coalesce(sum(r.amount_total),0),'pagado',coalesce(sum(r.amount_paid),0),'saldo',coalesce(sum(r.balance_due),0)) INTO before FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id=r.event_id WHERE e.pool_id=p_pool_id;
 IF pool.native_flow_enabled IS DISTINCT FROM p_enabled THEN
  UPDATE public.trip_capacity_pools SET native_flow_enabled=p_enabled WHERE id=p_pool_id;
  WITH upd AS (
   UPDATE public.trip_assisted_bookings b SET expires_at=CASE WHEN p_enabled THEN 'infinity'::timestamptz ELSE now()+make_interval(hours=>pool.assisted_validity_hours) END
   WHERE b.pool_id=p_pool_id AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL)
    AND (p_enabled OR b.expires_at='infinity'::timestamptz)
   RETURNING b.id)
  INSERT INTO public.trip_assisted_history(booking_id,actor,action,details)
   SELECT id,auth.uid(),CASE WHEN p_enabled THEN 'flujo_nativo_habilitado' ELSE 'flujo_nativo_deshabilitado' END,jsonb_build_object('motivo',trim(p_note),'sin_vencimiento',p_enabled) FROM upd;
  GET DIAGNOSTICS touched=ROW_COUNT;
 END IF;
 SELECT jsonb_build_object('reservas',count(*),'activas',count(*) FILTER(WHERE r.cancelled_at IS NULL),'total',coalesce(sum(r.amount_total),0),'pagado',coalesce(sum(r.amount_paid),0),'saldo',coalesce(sum(r.balance_due),0)) INTO after FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id=r.event_id WHERE e.pool_id=p_pool_id;
 RETURN jsonb_build_object('ok',true,'enabled',p_enabled,'changed',pool.native_flow_enabled IS DISTINCT FROM p_enabled,'bookings_touched',touched,'before',before,'after',after);
END $f$;
REVOKE ALL ON FUNCTION public.admin_set_trip_native_flow(uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_trip_native_flow(uuid,boolean,text) TO authenticated;