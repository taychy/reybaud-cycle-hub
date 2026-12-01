import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Rol admin validado en servidor (has_role). Solo para mostrar UI; la seguridad real es RLS. */
export function useAdminRole() {
  const q = useQuery({
    queryKey: ["has-role-admin"],
    staleTime: 300_000,
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return false;
      const { data } = await supabase.rpc("has_role", { _user_id: session.user.id, _role: "admin" });
      return data === true;
    },
  });
  return { isAdmin: q.data === true, loading: q.isLoading };
}
