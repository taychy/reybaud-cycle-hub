import { onlineInventory } from "@/lib/sl27Availability";
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export type Capacity =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; remaining: number; commercialCap: number; guard?: boolean };

const LOADING: Capacity = { status: 'loading' };
const ERROR: Capacity = { status: 'error' };

export function parseCapacity(data: unknown): Capacity {
  const row = data as Record<string, unknown> | null;
  const count = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
  if (row?.ok !== true || !count(row.remaining) || !count(row.commercial_cap) ||
      !count(row.group_capacity) || row.remaining > Math.min(row.commercial_cap, row.group_capacity)) return ERROR;
  return { status: 'ready', remaining: row.remaining, commercialCap: row.commercial_cap,
    ...(row.total_capacity === 22 && !('protected_count' in row) ? { guard: true } : {}) };
}

export const places = (cap: Capacity) => cap.status === 'ready' ? cap.remaining : 0;
export function capacityLabel(cap: Capacity) {
  if (cap.status !== 'ready') return cap.status === 'loading' ? 'Consultando cupo…' : 'Cupo a confirmar';
  if (!cap.remaining) return 'Sin cupo';
  return cap.remaining === 1 ? '1 plaza disponible' : cap.remaining + ' plazas disponibles';
}

// One snapshot for cards, selector and checkout. A new camp never borrows the
// previous camp's numbers. The server still checks the final request under lock.
export function useSanLuisCapacity(eventId: string, packageIds: readonly string[]) {
  const ids = packageIds.join(',');
  const key = eventId + ':' + ids;
  const [current, setCurrent] = useState<{ key: string; entries: Record<string, Capacity> }>();
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const turn = ++seq.current;
    const entries = await Promise.all(ids.split(',').filter(Boolean).map(async (id): Promise<[string, Capacity]> => {
      let timeout: number | undefined;
      try {
        const response = await Promise.race([
          supabase.rpc('get_trip_request_capacity', { p_event_id: eventId, p_package_id: id }),
          new Promise<never>((_, reject) => { timeout = window.setTimeout(reject, 12000); }),
        ]);
        return [id, response.error ? ERROR : parseCapacity(onlineInventory(eventId, id, response.data))];
      } catch {
        return [id, ERROR];
      } finally {
        window.clearTimeout(timeout);
      }
    }));
    if (turn !== seq.current) return;
    const next = Object.fromEntries(entries) as Record<string, Capacity>;
    setCurrent({ key, entries: next });
    return next;
  }, [key, eventId, ids]);

  useEffect(() => {
    if (!ids) return;
    const visible = () => { if (document.visibilityState !== 'hidden') void refresh(); };
    void refresh();
    const timer = window.setInterval(visible, 60000);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    return () => {
      ++seq.current;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', visible);
    };
  }, [ids, refresh]);

  const get = (id: string): Capacity => current?.key === key ? current.entries[id] ?? LOADING : LOADING;
  return { get, refresh };
}
export type SanLuisCapacity = ReturnType<typeof useSanLuisCapacity>;
