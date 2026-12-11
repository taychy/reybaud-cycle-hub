-- Reversa de la migración 0154_trip_native_flow (opción B, San Luis enero). NO se ejecuta sola.
-- 1) Apagar el modo en el grupo (devuelve la vigencia a las reservas impagas y deja rastro):
--      SELECT public.admin_set_trip_native_flow('07180718-2027-4027-8027-000000000039', false, 'Reversa opción B');
--    Con el modo apagado todo vuelve a comportarse como antes aunque la migración siga aplicada.
-- 2) Solo si además se quiere retirar la migración: restaurar los triggers originales.
--    Las funciones de guarda originales nunca se modificaron. No borra reservas, pagos, cuotas ni historial.
DROP TRIGGER IF EXISTS trip_native_flow_booking_expiry ON public.trip_assisted_bookings;
DROP TRIGGER IF EXISTS aaa_trip_native_flow_payment_guard ON public.reservation_payments;
DROP TRIGGER IF EXISTS aaa_trip_native_flow_installment_delete ON public.reservation_installments;
DROP TRIGGER IF EXISTS aaa_trip_assisted_installment_guard_del ON public.reservation_installments;
DROP TRIGGER IF EXISTS zzzzz_trip_native_flow_guard ON public.event_reservations;
DROP TRIGGER IF EXISTS zzzzz_trip_capacity_native_guard_upd ON public.event_reservations;
DROP TRIGGER IF EXISTS aaa_trip_native_payment_intent_closed ON public.reservation_payment_intents;
CREATE TRIGGER aaa_trip_native_payment_intent_closed BEFORE INSERT OR UPDATE ON public.reservation_payment_intents FOR EACH ROW EXECUTE FUNCTION public._trip_native_payment_intent_closed();
DROP TRIGGER IF EXISTS aaa_trip_native_payment_closed ON public.reservation_payments;
CREATE TRIGGER aaa_trip_native_payment_closed BEFORE INSERT OR UPDATE ON public.reservation_payments FOR EACH ROW EXECUTE FUNCTION public._trip_native_payment_closed();
DROP TRIGGER IF EXISTS aaa_trip_assisted_installment_guard ON public.reservation_installments;
CREATE TRIGGER aaa_trip_assisted_installment_guard BEFORE INSERT OR DELETE OR UPDATE ON public.reservation_installments FOR EACH ROW EXECUTE FUNCTION public._trip_assisted_installment_guard();
DROP TRIGGER IF EXISTS zzzzz_trip_capacity_native_guard ON public.event_reservations;
CREATE TRIGGER zzzzz_trip_capacity_native_guard BEFORE INSERT OR DELETE OR UPDATE ON public.event_reservations FOR EACH ROW EXECUTE FUNCTION public._trip_capacity_native_closed();
-- La columna trip_capacity_pools.native_flow_enabled queda en false (no se elimina).
DROP TRIGGER IF EXISTS aaa_trip_native_mp_intent_closed ON public.reservation_payment_intents; -- 0156: Mercado Pago cerrado por defecto
