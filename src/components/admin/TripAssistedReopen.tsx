import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2 } from 'lucide-react';
import { assistedRpc, canOfferAssistedReopen, type AssistedReopenCandidate } from '@/lib/tripAssistedSale';

/**
 * Reapertura administrativa de una reserva asistida cancelada por vigencia vencida con pago validado.
 * Toda la autoridad está en el servidor (autorización de un solo uso, cupo, permisos e historial);
 * acá solo se pide el motivo y se muestra el resultado real.
 */
export default function TripAssistedReopen({ reservation, onDone }: { reservation: AssistedReopenCandidate & { id: string }; onDone: () => void | Promise<void> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  if (!canOfferAssistedReopen(reservation)) return null;
  const reopen = async () => {
    if (lock.current || reason.trim().length < 10) return;
    lock.current = true; setBusy(true); setError('');
    try {
      await assistedRpc('admin_reopen_trip_assisted_reservation', { p_reservation_id: reservation.id, p_reason: reason.trim() });
      setReason('');
      await onDone();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo reabrir la reserva.'); }
    finally { lock.current = false; setBusy(false); }
  };
  return <section aria-label="Reabrir reserva cancelada" className="rounded-xl border border-border p-4 space-y-3">
    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Reabrir reserva cancelada</h4>
    <p className="text-sm text-muted-foreground">Esta reserva tiene un pago validado. Si se canceló por vencimiento, podés reabrirla: vuelve a «pendiente de pago» si hay cupo, conserva pagos y cuotas, y queda registrado quién la reabrió y por qué. No se confirma sola ni envía avisos; después hay que volver a asignarle la habitación.</p>
    <div className="space-y-1">
      <Label htmlFor="assisted-reopen-reason">Motivo de la reapertura *</Label>
      <Textarea id="assisted-reopen-reason" value={reason} onChange={e => setReason(e.target.value)} disabled={busy} placeholder="Mínimo 10 caracteres" />
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button variant="outline" disabled={busy || reason.trim().length < 10} onClick={() => void reopen()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Reabrir reserva</Button>
  </section>;
}
