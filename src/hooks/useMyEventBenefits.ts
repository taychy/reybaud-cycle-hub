import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseMyEventBenefits, type MyEventBenefits } from "@/lib/eventBenefits";

const NO_SESSION: MyEventBenefits = { access: false, reason: "sin_sesion", benefits: [] };

/**
 * Consulta única de beneficios del alumno. Sin `eventId` devuelve la lista; con `eventId`, el de esa carrera.
 * Sin sesión no consulta nada. El servidor decide el derecho y qué beneficios están vigentes y publicados.
 */
export function useMyEventBenefits(eventId?: string) {
  return useQuery({
    queryKey: ["my-event-benefits", eventId ?? "all"],
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<MyEventBenefits> => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return NO_SESSION;
      const { data, error } = await supabase.rpc("get_my_event_benefits", eventId ? { p_event_id: eventId } : {});
      if (error) throw error;
      return parseMyEventBenefits(data);
    },
  });
}
