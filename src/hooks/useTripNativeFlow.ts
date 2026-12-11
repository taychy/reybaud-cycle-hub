import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Whether a trip's reservations are charged through the standard Eventos y Viajes
 * circuit (payments, installments, extras) instead of the assisted receipt.
 * The server is the authority; `undefined` means "still unknown" and callers must
 * not offer any payment action until it resolves.
 */
export function useTripNativeFlow(eventId: string | null | undefined) {
  const { data } = useQuery({
    queryKey: ["trip-native-flow", eventId],
    enabled: !!eventId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("trip_native_flow_enabled", { p_event_id: eventId });
      if (error) throw error;
      return data === true;
    },
  });
  return eventId ? data : false;
}

/**
 * Whether Mercado Pago links may be offered for this trip. Closed by default on
 * shared-capacity trips; `undefined` (unknown) must be treated as closed.
 */
export function useTripMpEnabled(eventId: string | null | undefined) {
  const { data } = useQuery({
    queryKey: ["trip-mp-enabled", eventId],
    enabled: !!eventId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("trip_native_mp_enabled", { p_event_id: eventId });
      if (error) throw error;
      return data === true;
    },
  });
  return eventId ? data : true;
}
