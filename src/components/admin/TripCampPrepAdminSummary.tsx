import { useQuery } from '@tanstack/react-query';
import { getCampPrep, isCampPrepUnavailable } from '@/lib/tripCampPrep';
import { formatPrice } from '@/lib/currency';

/** Read-only view of a participant's camp prep and extra requests (never writes reservation_addons). */
export default function TripCampPrepAdminSummary({ reservationId }: { reservationId: string }) {
  const q = useQuery({ queryKey: ['trip-camp-prep', reservationId], queryFn: () => getCampPrep(reservationId), retry: false });
  if (q.isLoading) return null;
  if (q.error) return isCampPrepUnavailable(q.error) ? null : <p className="text-xs text-muted-foreground">Sin ficha del camp para esta reserva.</p>;
  const d = q.data!; const p = d.prep as Record<string, unknown>;
  const reqs = Object.entries(d.requests);
  const name = (id: string) => d.extras.find(e => e.id === id)?.nombre ?? 'Extra';
  return <div className="rounded-md border border-border/50 p-2 text-xs space-y-1" aria-label="Ficha del camp">
    <p className="font-medium">Ficha del camp</p>
    <p>Jersey: {String(p.jersey ?? '—')} · Pelotón: {p.peloton === 'no_se' ? 'No sé' : String(p.peloton ?? '—')}{p.bici_transporte_interes ? ' · interés transporte bici' : ''}{p.noche_extra_interes ? ' · interés noche extra' : ''}</p>
    {reqs.length > 0 && <ul>{reqs.map(([id, r]) => <li key={id}>{name(id)} ×{r.cantidad}: {r.kind === 'priced' && r.precio ? `pedido a ${formatPrice(r.precio, (r.currency ?? 'ARS') as never)} (a confirmar)` : 'interés sin cargo'}</li>)}</ul>}
  </div>;
}
