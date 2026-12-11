ALTER TABLE public.trip_capacity_pools ADD COLUMN IF NOT EXISTS native_mp_enabled boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.trip_capacity_pools.native_mp_enabled IS 'Mercado Pago links for this pool. Off by default; requires native_flow_enabled and a separate, deliberate activation after real readiness evidence.';

CREATE OR REPLACE FUNCTION public.trip_native_mp_enabled(p_event_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT coalesce((SELECT p.native_flow_enabled AND p.native_mp_enabled FROM public.trip_capacity_events e JOIN public.trip_capacity_pools p ON p.id=e.pool_id WHERE e.event_id=p_event_id LIMIT 1), true)
$function$;
REVOKE ALL ON FUNCTION public.trip_native_mp_enabled(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trip_native_mp_enabled(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._trip_native_mp_intent_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.trip_native_mp_enabled((SELECT r.event_id FROM public.event_reservations r WHERE r.id=NEW.reservation_id)) THEN
  RAISE EXCEPTION 'Mercado Pago todavía no está habilitado para este viaje: usá transferencia o registro manual';
 END IF;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public._trip_native_mp_intent_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS aaa_trip_native_mp_intent_closed ON public.reservation_payment_intents;
CREATE TRIGGER aaa_trip_native_mp_intent_closed BEFORE INSERT ON public.reservation_payment_intents
 FOR EACH ROW WHEN (public._trip_native_flow_reservation(NEW.reservation_id)) EXECUTE FUNCTION public._trip_native_mp_intent_guard();