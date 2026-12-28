import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { parseMyEventBenefits, type MyEventBenefits } from "@/lib/eventBenefits";

const NO_SESSION: MyEventBenefits = { access: false, reason: "sin_sesion", benefits: [] };

export function useBenefitUserId() {
  // undefined = todavía no se sabe quién está; null = sin sesión.
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession()
      .then(({ data }) => { if (alive) setUid((cur) => (cur === undefined ? data.session?.user?.id ?? null : cur)); })
      .catch(() => { if (alive) setUid((cur) => (cur === undefined ? null : cur)); });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => { if (alive) setUid(session?.user?.id ?? null); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);
  return uid;
}

/**
 * Consulta única de beneficios del alumno. Sin `eventId` devuelve la lista; con `eventId`, el de esa carrera.
 * Sin sesión no consulta nada. El servidor decide el derecho y qué beneficios están vigentes y publicados.
 * El caché se separa por cuenta (y por ficha vista en «Ver como»): al cambiar de cuenta o cerrar sesión
 * nunca se muestra la respuesta de la cuenta anterior. El prefijo `my-event-benefits` sigue invalidando todo.
 */
export function useMyEventBenefits(eventId?: string) {
  const { isImpersonating, targetAlumno } = useImpersonation();
  const uid = useBenefitUserId();
  const viewer = uid ? `${uid}:${isImpersonating ? targetAlumno?.id ?? "?" : "self"}` : "anon";

  return useQuery({
    queryKey: ["my-event-benefits", viewer, eventId ?? "all"],
    enabled: uid !== undefined,
    staleTime: 60_000,
    // Solo mientras haya una convocatoria visible. React Query pausa en segundo plano.
    refetchInterval: (q) => q.state.data?.benefits.some(b => b.group) ? 45_000 : false,
    retry: false,
    queryFn: async (): Promise<MyEventBenefits> => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || session.user?.id !== uid) return NO_SESSION;
      const { data, error } = await supabase.rpc("get_my_event_benefits", eventId ? { p_event_id: eventId } : {});
      if (error) throw error;
      return parseMyEventBenefits(data);
    },
  });
}

/**
 * true solo cuando el servidor confirmó el acceso a beneficios para la cuenta actual.
 * Mientras carga, si la consulta falla o si no hay derecho, es false (se oculta el acceso).
 */
export function useBenefitsAccess(): boolean {
  const q = useMyEventBenefits();
  return q.isSuccess && q.data?.access === true;
}
