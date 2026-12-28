import { useTripNativeFlow } from '@/hooks/useTripNativeFlow';
import { useSanLuisCapacity, capacityLabel, type Capacity } from '@/hooks/useSanLuisCapacity';

export default function SanLuisCommercialStatus({ eventId, packageId, capacity }: { eventId: string; packageId: string; price?: number; capacity?: Capacity }) {
 const own = useSanLuisCapacity(eventId, capacity ? [] : [packageId]);
 const cap = capacity ?? own.get(packageId);
 const nativeFlow = useTripNativeFlow(eventId) !== false;
 return <div aria-label="Capacidad y plan previsto" className="border-t border-border pt-4 space-y-3 text-sm">
  <p className="font-medium" role="status">{capacityLabel(cap)}</p>
  {!capacity && cap.status==='error' && <button type="button" className="underline" onClick={() => void own.refresh()}>Reintentar</button>}
  <p className="leading-relaxed">{nativeFlow ? 'Tu reserva pendiente conserva sus plazas, sin vencimiento automático. Se confirma al acreditarse la seña.' : 'Tu reserva pendiente retiene plazas 48h; administración valida la distribución antes de habilitar la transferencia. Se confirma al acreditarse la seña.'}</p>
  <p className="text-muted-foreground leading-relaxed">La disponibilidad de alojamiento se valida para cada reserva; no hay habitación confirmada todavía.</p>
 </div>;
}
