import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { supabase } from "@/integrations/supabase/client";

import type { GroupAction, GroupAdminAction, GroupAdminData } from "@/lib/groupBenefits";
import { useBenefitUserId } from "@/hooks/useMyEventBenefits";

// Firma acotada de las RPC nuevas hasta que se regeneren los tipos de la base.
type RpcResult<T> = PromiseLike<{ data: T | null; error: Error | null }>;
const groups = supabase as unknown as {
  rpc(name: "admin_group_benefit", args: { p_event_id: string; p_input: GroupAdminAction | null }): RpcResult<GroupAdminData>;
  rpc(name: "student_group_benefit", args: { p_event_id: string; p_input: GroupAction & { consent?: boolean } }): RpcResult<void>;
};

function notifyError(error: Error) {
  toast.error(error.message || "No se pudo guardar. Volvé a intentarlo.");
}

export function useGroupAdmin(eventId: string, enabled = true) {
  const qc = useQueryClient();
  const uid = useBenefitUserId();
  const { isImpersonating } = useImpersonation();
  const queryKey = ["admin-group-benefit", uid, eventId, isImpersonating] as const;
  async function run(input?: GroupAdminAction): Promise<GroupAdminData> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!uid || isImpersonating || session?.user.id !== uid) throw new Error("Volvé a ingresar con tu perfil de administración.");
    const { data, error } = await groups.rpc("admin_group_benefit", {
      p_event_id: eventId, p_input: input ?? null,
    });
    if (error) throw error;
    if (!data) throw new Error("No se pudo leer la carrera.");
    return data;
  }
  const query = useQuery({
    queryKey, queryFn: () => run(), enabled: enabled && !!uid && !!eventId && !isImpersonating,
    gcTime: 0, retry: false, staleTime: 0,
  });
  const mutation = useMutation<void, Error, GroupAdminAction>({
    mutationFn: async (input) => {
      const result = await run(input);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData(queryKey, result);
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["my-event-benefits"] }); },
    onError: (err) => {
      notifyError(err);
      void qc.invalidateQueries({ queryKey });
    },
  });
  return { query, mutation };
}

export function useGroupAction(eventId: string) {
  const qc = useQueryClient();
  const { isImpersonating } = useImpersonation();
  const uid = useBenefitUserId();
  return useMutation<void, Error, GroupAction>({
    mutationFn: async (input) => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!uid || isImpersonating || session?.user.id !== uid) throw new Error("Ingresá con tu perfil de alumno.");
      const { error } = await groups.rpc("student_group_benefit", {
        p_event_id: eventId, p_input: input.action === "report" ? { ...input, consent: true } : input,
      });
      if (error) throw error;
    },
    onError: notifyError,
    onSettled: async () => {
      await Promise.all(["my-event-benefits", "admin-group-benefit"].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    },
  });
}
