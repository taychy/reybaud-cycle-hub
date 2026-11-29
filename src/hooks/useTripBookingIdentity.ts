import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useImpersonation } from '@/contexts/ImpersonationContext';

export type TripBookingIdentity = { id: string; firstName: string; lastName: string; email: string; phone: string };

/** Read-only, session-scoped contact data; never registers aliases or trusts typed emails. */
export function useTripBookingIdentity() {
  const { isImpersonating } = useImpersonation();
  const [state, setState] = useState<{ identity: TripBookingIdentity | null; loading: boolean; error: string; revision: number }>({ identity: null, loading: true, error: '', revision: 0 });
  useEffect(() => {
    let alive = true;
    let generation = 0;
    let currentUser: string | null | undefined;
    const resolve = (userId: string | null) => {
      if (!alive || currentUser === userId) return;
      currentUser = userId;
      const request = ++generation;
      setState(s => ({ identity: null, loading: !!userId && !isImpersonating, error: '', revision: s.revision + 1 }));
      if (!userId || isImpersonating) return;
      // Defer authenticated reads outside the auth callback's lock.
      void Promise.resolve().then(async () => {
        try {
          const { data: { user }, error: authError } = await supabase.auth.getUser();
          if (authError || !user || user.id !== userId) throw new Error('Sesión no verificada');
          const { data: id, error: idError } = await supabase.rpc('current_alumno_id');
          if (idError) throw idError;
          if (!alive || request !== generation) return;
          if (!id) { setState(s => ({ ...s, loading: false })); return; }
          const { data, error } = await supabase.from('alumnos').select('id,nombre,apellido,email,telefono').eq('id', id).maybeSingle();
          if (error) throw error;
          if (!alive || request !== generation) return;
          setState(s => ({ ...s, loading: false, identity: data ? { id: data.id, firstName: data.nombre ?? '', lastName: data.apellido ?? '', email: data.email ?? '', phone: data.telefono ?? '' } : null }));
        } catch {
          if (alive && request === generation) setState(s => ({ ...s, identity: null, loading: false, error: 'No pudimos cargar tus datos. Podés completarlos para esta reserva.' }));
        }
      });
    };
    if (isImpersonating) resolve(null);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => resolve(session?.user.id ?? null));
    void supabase.auth.getSession().then(({ data: { session } }) => { if (currentUser === undefined) resolve(session?.user.id ?? null); }).catch(() => resolve(null));
    return () => { alive = false; generation++; subscription.unsubscribe(); };
  }, [isImpersonating]);
  return { ...state, identity: isImpersonating ? null : state.identity, isImpersonating };
}