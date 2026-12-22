import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Usuarios vinculados a profesor o administración: identifica al staff con ficha de alumno. */
export function useStaffUserIds() {
  return useQuery({
    queryKey: ["staff-user-ids"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [coaches, roles, admins] = await Promise.all([
        supabase.from("coaches").select("user_id"),
        supabase.from("user_roles").select("user_id, role").in("role", ["coach", "admin"]),
        supabase.from("admin_profiles").select("user_id"),
      ]);
      const err = coaches.error || roles.error || admins.error;
      if (err) throw err;
      const set = new Set<string>();
      for (const row of [...(coaches.data || []), ...(roles.data || []), ...(admins.data || [])]) {
        if ((row as any).user_id) set.add((row as any).user_id as string);
      }
      return set;
    },
  });
}
