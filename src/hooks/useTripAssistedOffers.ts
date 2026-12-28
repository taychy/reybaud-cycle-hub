import { useEffect, useState } from 'react';
import { assistedOfferSchema, assistedRpc, type AssistedOffer } from '@/lib/tripAssistedSale';

export type AssistedOfferEntry = { status: 'loading' } | { status: 'error' } | { status: 'ready'; offer: AssistedOffer };
const REFRESH_MS = 60000;

/**
 * Current server offer (active price stage) for each package of one trip.
 * Display only: the server re-reads the price when the reservation is created.
 * Re-reads every minute and when the tab becomes visible, so a stage edited in
 * administration shows up without a code change. A failed read never keeps an old price.
 */
export function useTripAssistedOffers(eventId: string, packageIds: readonly string[]) {
  const key = `${eventId}:${packageIds.join(',')}`;
  const [state, setState] = useState<{ key: string; offers: Record<string, AssistedOfferEntry> }>({ key, offers: {} });
  useEffect(() => {
    let alive = true;
    const ids = key.split(':')[1].split(',').filter(Boolean);
    const load = async () => {
      const entries = await Promise.all(ids.map(async (id): Promise<[string, AssistedOfferEntry]> => {
        try {
          const parsed = assistedOfferSchema.safeParse(await assistedRpc('get_trip_assisted_offer', { p_event_id: eventId, p_package_id: id }));
          return [id, parsed.success ? { status: 'ready', offer: parsed.data } : { status: 'error' }];
        } catch { return [id, { status: 'error' }]; }
      }));
      if (alive) setState({ key, offers: Object.fromEntries(entries) });
    };
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [key, eventId]);
  const offers = state.key === key ? state.offers : {};
  return (id: string): AssistedOfferEntry => offers[id] ?? { status: 'loading' };
}
