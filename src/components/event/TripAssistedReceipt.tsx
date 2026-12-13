import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Copy, RefreshCw } from 'lucide-react';
import { formatPrice } from '@/lib/currency';
import { assistedState, type AssistedReceipt, assistedNoExpiry } from '@/lib/tripAssistedSale';
import TripConsumerRequestControls from '@/components/reservation/TripConsumerRequestControls';

/** allowPay: participant surfaces only. Mercado Pago also needs the server's mp_enabled and reuses the standard event preference. */
export default function TripAssistedReceipt({ receipt, onRefresh, privateLink, allowPay = false, payAuth }: { receipt: AssistedReceipt; onRefresh?: () => void; privateLink?: string; allowPay?: boolean; /** Proof of access the server checks before starting a charge (booking or recovery secret). */ payAuth?: Record<string, string> }) {
  const [paying, setPaying] = useState<string | null>(null);
  const [payError, setPayError] = useState('');
  const pay = async (reservationId: string, installment: number) => {
    if (paying) return;
    setPaying(reservationId); setPayError('');
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-event-mp-preference`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY }, body: JSON.stringify({ ...payAuth, reservation_id: reservationId, installment_number: installment }) });
      const data = await res.json();
      if (!res.ok || !data?.init_point) throw new Error(data?.error || 'No pudimos abrir Mercado Pago. Intentá nuevamente o pagá por transferencia.');
      window.location.href = data.init_point;
    } catch (e) { setPayError(e instanceof Error ? e.message : 'No pudimos abrir Mercado Pago.'); setPaying(null); }
  };
  const state = assistedState(receipt);
  const expired = state === 'pendiente_seña' && new Date(receipt.expires_at).getTime() < Date.now();
  return <section className="space-y-5" aria-label="Mi reserva San Luis">
    <div role="status" className="space-y-2"><h3 className="text-3xl">{state === 'confirmada' ? 'Reserva confirmada · seña acreditada' : state === 'cancelada' ? 'Reserva cancelada' : expired ? 'Vigencia vencida · consultar administración' : 'Reserva creada · pendiente de seña'}</h3><p className="text-sm break-all">Referencia: <strong>{receipt.reference}</strong></p></div>
    {state === 'pendiente_seña' && assistedNoExpiry(receipt.expires_at) && <p className="text-sm text-muted-foreground">Tu plaza queda reservada. La reserva se confirma al acreditarse la seña. Los medios de pago figuran acá abajo y también en tu reserva de Eventos y Viajes.</p>}
    {state === 'pendiente_seña' && !assistedNoExpiry(receipt.expires_at) && <p className="text-sm text-muted-foreground">Plaza retenida hasta {new Date(receipt.expires_at).toLocaleString('es-AR')}. Administración valida identidad y alojamiento antes de habilitar las instrucciones. La reserva se confirma únicamente al acreditar la seña y las cuotas vencidas.</p>}
    <div className="space-y-4">{receipt.reservations.map(r => <article key={r.id} className="border border-border rounded-lg p-4 space-y-2"><h4 className="font-semibold">{r.name}</h4><p className="text-sm">{r.package}</p><div className="grid grid-cols-2 gap-3 text-sm"><p>Total<br /><strong>{formatPrice(r.total,'ARS')}</strong></p><p>Acreditado<br /><strong>{formatPrice(r.paid,'ARS')}</strong></p><p>Saldo del evento<br /><strong>{formatPrice(r.balance,'ARS')}</strong></p><p>Exigible ahora<br /><strong>{formatPrice(r.due_now,'ARS')}</strong></p></div><ul className="text-xs text-muted-foreground space-y-1">{r.installments.map((i,index)=><li key={index}>{i.label}: {formatPrice(i.amount,'ARS')} · {i.due_date?.split('-').reverse().join('/')} · acreditado {formatPrice(i.paid,'ARS')}</li>)}</ul>{allowPay && !!payAuth && receipt.mp_enabled === true && r.status !== 'cancelada' && r.due_now > 0 && r.next_installment != null && <Button disabled={!!paying} onClick={() => void pay(r.id, r.next_installment as number)}>{paying === r.id ? 'Abriendo Mercado Pago…' : 'Pagar con Mercado Pago'}</Button>}</article>)}</div>
    {payError && <p role="alert" className="text-destructive text-sm">{payError}</p>}
    {receipt.transfer && state !== 'cancelada' && receipt.reservations.some(r=>r.due_now>0) && <div className="border-l-2 border-accent pl-4 space-y-2"><h4 className="font-semibold">Transferencia · Eventos y Viajes</h4><p className="text-sm">Titular: {receipt.transfer.titular}</p><p className="text-sm break-all">Alias: <strong>{receipt.transfer.alias}</strong></p><p className="text-sm break-all">CBU/CVU: {receipt.transfer.cbu}</p><p className="text-sm">Importe exigible del grupo: <strong>{formatPrice(receipt.reservations.reduce((sum,r)=>sum+r.due_now,0),'ARS')}</strong></p><p className="text-xs text-muted-foreground">Indicá la referencia de reserva en el comprobante y presentalo a administración por el canal oficial de Reybaud. Un comprobante informado no acredita dinero: administración coteja el ingreso real. No transfieras después del vencimiento de la reserva sin consultar primero.</p><Button variant="outline" size="sm" onClick={()=>void navigator.clipboard.writeText(receipt.transfer?.alias ?? '')}><Copy className="h-4 w-4"/>Copiar alias</Button></div>}
    <div className="flex flex-wrap gap-2">{onRefresh && <Button variant="outline" onClick={onRefresh}><RefreshCw className="h-4 w-4"/>Actualizar estado</Button>}{privateLink && <Button variant="outline" onClick={()=>void navigator.clipboard.writeText(privateLink)}><Copy className="h-4 w-4"/>Copiar mi enlace privado</Button>}</div>
    {privateLink && <p className="text-sm text-muted-foreground border-l-2 border-border pl-3">Para completar tu ficha del camp (talle, pelotón, emergencias y extras) ingresá con tu cuenta. Si todavía no tenés acceso individual, pedile a administración que lo verifique: este enlace del grupo solo permite consultar.</p>}
    <TripConsumerRequestControls eventId={receipt.event_id} reference={receipt.reference}/>
  </section>;
}