import { useQuery } from '@tanstack/react-query';
import { REQUEST_STATUS_LABEL, formatCampDate, getCampPrep } from '@/lib/tripCampPrep';
import { formatPrice } from '@/lib/currency';

/** Read-only view of one participant's camp prep and extra requests; decisions live in TripCampExtrasAdminPanel. */
export default function TripCampPrepAdminSummary({ reservationId }: { reservationId: string }) {
  const q = useQuery({ queryKey: ['trip-camp-prep', reservationId], queryFn: () => getCampPrep(reservationId), retry: false });
  if (q.isLoading || q.error) return null;
  const d = q.data!; const p = d.prep as Record<string, unknown>;
  return <div className="rounded-md border border-border/50 p-2 text-xs space-y-1" aria-label="Ficha del camp">
    <p className="font-medium">Ficha del camp</p>
    <p>Jersey: {String(p.jersey ?? '—')} · Pelotón: {p.peloton === 'no_se' ? 'No sé' : String(p.peloton ?? '—')}{p.bici_transporte_interes ? ' · interés transporte bici' : ''}{p.noche_extra_interes ? ' · interés noche previa' : ''}</p>
    {d.requests.length > 0 && <ul>{d.requests.map(r => <li key={r.id}>{r.nombre}{r.service_date ? ` ${formatCampDate(r.service_date)}` : ''} ×{r.cantidad} · {formatPrice(r.unit_price * r.cantidad, r.currency as never)} · {REQUEST_STATUS_LABEL[r.status]}</li>)}</ul>}
    <p className="text-muted-foreground">Los extras de esta reserva se resuelven desde “Extras del camp”, no desde esta lista.</p>
  </div>;
}
