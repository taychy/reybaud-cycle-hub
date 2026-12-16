import { useState } from 'react';
import { toast } from 'sonner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  REQUEST_STATUS_LABEL, addCampExtraAdmin, adminAddableExtras, adminExtraMaxQty, adminExtraNeedsDate, campDates, confirmChargeCampExtra,
  formatCampDate, getCampPrep, getTripExtrasSummary, needsDateToConfirm, removeCampExtraAdmin,
} from '@/lib/tripCampPrep';
import { formatPrice } from '@/lib/currency';

const money = (n: number, c = 'ARS') => formatPrice(n, c as never);

/** One participant's camp prep and extras, operated from the reservation sheet. Adding or confirming an extra is a single
 *  audited server action that raises total and balance; it never records a payment nor changes installments. */
export default function TripCampPrepAdminSummary({ reservationId, onChanged }: { reservationId: string; onChanged?: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['trip-camp-prep', reservationId], queryFn: () => getCampPrep(reservationId), retry: false });
  const sum = useQuery({ queryKey: ['trip-extras-summary', reservationId], queryFn: () => getTripExtrasSummary(reservationId), enabled: !!q.data, retry: false });
  const [addonId, setAddonId] = useState(''); const [qty, setQty] = useState('1'); const [date, setDate] = useState('');
  const [consent, setConsent] = useState(false); const [note, setNote] = useState('');
  const [dates, setDates] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<{ id: string; note: string } | null>(null);
  const [message, setMessage] = useState('');
  const settle = {
    onSuccess: () => {
      // The sheet reloads after a change, so the confirmation also goes to a toast that survives the reload.
      toast.success('Extra actualizado: total y saldo al día; no se registró ningún pago.');
      setMessage('Listo. Total y saldo actualizados; no se registró ningún pago.'); setAddonId(''); setQty('1'); setDate(''); setConsent(false); setNote(''); setRemoving(null);
      void qc.invalidateQueries({ queryKey: ['trip-camp-prep', reservationId] }); void qc.invalidateQueries({ queryKey: ['trip-extras-summary', reservationId] });
      void qc.invalidateQueries({ queryKey: ['trip-camp-extras-admin'] }); onChanged?.();
    },
    onError: (e: Error) => setMessage(e.message || 'No se pudo completar la acción.'),
  };
  const add = useMutation({ mutationFn: (v: { extra: { id: string; precio: number | null }; qty: number; date: string | null; note: string | null }) => addCampExtraAdmin(reservationId, v.extra, v.qty, v.date, true, v.note), ...settle });
  const charge = useMutation({ mutationFn: (v: { id: string; date: string | null }) => confirmChargeCampExtra(v.id, v.date), ...settle });
  const remove = useMutation({ mutationFn: (v: { id: string; note: string }) => removeCampExtraAdmin(v.id, v.note), ...settle });
  if (q.isLoading || q.error) return null;
  const d = q.data!; const p = d.prep as Record<string, unknown>;
  const busy = add.isPending || charge.isPending || remove.isPending;
  const enabled = sum.data?.financial_enabled === true;
  const addable = adminAddableExtras(d.extras, d.requests); const extra = addable.find(x => x.id === addonId);
  const validDates = campDates(d.event_start, d.event_end);
  const needDate = !!extra && adminExtraNeedsDate(extra); const max = extra ? adminExtraMaxQty(extra) : 1;
  const n = Math.min(max, Math.max(1, parseInt(qty || '1', 10) || 1));
  return <div className="rounded-md border border-border/50 p-2 text-xs space-y-2" aria-label="Ficha del camp">
    <p className="font-medium">Ficha del camp</p>
    <p>Jersey: {String(p.jersey ?? '—')} · Pelotón: {p.peloton === 'no_se' ? 'No sé' : String(p.peloton ?? '—')}{p.bici_transporte_interes ? ' · interés transporte bici' : ''}{p.noche_extra_interes ? ' · interés noche previa' : ''}</p>
    {sum.data && <p aria-label="Desglose de extras">Paquete {sum.data.base != null ? money(sum.data.base) : '—'} · Extras {money(sum.data.extras_total)} · <strong>Saldo de extras {money(sum.data.extras_balance)}</strong> · Cuotas pendientes {money(sum.data.installments_balance)}</p>}
    <p className="text-muted-foreground">Un pedido pendiente no genera cargo. Al confirmarlo, el extra se suma al total y al saldo; las cuotas y sus fechas no cambian y el extra se cobra aparte.</p>
    {sum.data && !enabled && <p role="alert" className="text-destructive">El cargo de extras está deshabilitado para este viaje.</p>}
    {d.requests.length > 0 && <ul className="space-y-2">{d.requests.map(r => {
      const open = r.status === 'solicitada' || r.status === 'confirmada'; const wantDate = r.status === 'solicitada' && needsDateToConfirm(r); const picked = dates[r.id] ?? '';
      return <li key={r.id} className="rounded border border-border/50 p-2 space-y-1">
        <p>{r.nombre}{r.service_date ? ` ${formatCampDate(r.service_date)}` : ''} ×{r.cantidad} · {money(r.unit_price * r.cantidad, r.currency)} · {REQUEST_STATUS_LABEL[r.status]}{r.decision_note ? ` · ${r.decision_note}` : ''}</p>
        {enabled && open && <div className="flex flex-wrap items-center gap-2">
          {wantDate && <select aria-label={`Fecha de ${r.nombre}`} className="h-8 rounded-md border border-input bg-background px-2" value={picked} onChange={e => setDates(prev => ({ ...prev, [r.id]: e.target.value }))}>
            <option value="">Fecha del servicio…</option>{validDates.map(x => <option key={x} value={x}>{formatCampDate(x)}</option>)}</select>}
          <Button size="sm" className="h-8" disabled={busy || (wantDate && !picked)} onClick={() => { if (window.confirm(`Vas a confirmar "${r.nombre}" y sumar ${money(r.unit_price * r.cantidad, r.currency)} al total y al saldo de esta reserva. No se registra ningún pago. ¿Confirmás?`)) charge.mutate({ id: r.id, date: wantDate ? picked : null }); }}>Confirmar y sumar al saldo</Button>
        </div>}
        {r.status === 'cargada' && (removing?.id === r.id
          ? <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Motivo de la baja del extra" placeholder="Motivo de la baja" maxLength={300} className="h-8 flex-1 min-w-[10rem]" value={removing.note} onChange={e => setRemoving({ id: r.id, note: e.target.value })} />
              <Button size="sm" variant="destructive" className="h-8" disabled={busy || removing.note.trim().length < 5} onClick={() => remove.mutate({ id: r.id, note: removing.note.trim() })}>Quitar extra</Button>
              <Button size="sm" variant="ghost" className="h-8" onClick={() => setRemoving(null)}>Volver</Button>
            </div>
          : <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => setRemoving({ id: r.id, note: '' })}>Quitar…</Button>)}
      </li>;
    })}</ul>}
    {enabled && addable.length > 0 && <div className="rounded border border-border/50 p-2 space-y-2 bg-muted/20" aria-label="Agregar extra a la reserva">
      <p className="font-medium">Agregar extra</p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Extra a agregar" className="h-8 flex-1 min-w-[10rem] rounded-md border border-input bg-background px-2" value={addonId} onChange={e => { setAddonId(e.target.value); setQty('1'); setDate(''); }}>
          <option value="">Elegí un extra…</option>{addable.map(x => <option key={x.id} value={x.id}>{x.nombre} — {money(x.precio as number, x.currency)}</option>)}</select>
        <Input aria-label="Cantidad" className="h-8 w-16" type="number" min={1} max={max} disabled={max === 1} value={max === 1 ? '1' : qty} onChange={e => setQty(e.target.value)} />
        {needDate && <select aria-label="Fecha del servicio" className="h-8 rounded-md border border-input bg-background px-2" value={date} onChange={e => setDate(e.target.value)}>
          <option value="">Fecha…</option>{validDates.map(x => <option key={x} value={x}>{formatCampDate(x)}</option>)}</select>}
      </div>
      <label className="flex items-start gap-2"><Checkbox checked={consent} disabled={busy} onCheckedChange={v => setConsent(v === true)} aria-label="El participante pidió este extra y conoce su precio" /><span>Confirmo que el participante pidió este extra y conoce su precio.</span></label>
      <Input aria-label="Nota del extra" className="h-8" placeholder="Nota (opcional)" maxLength={300} value={note} onChange={e => setNote(e.target.value)} />
      <Button size="sm" className="h-8 w-full" disabled={busy || !extra || !consent || (needDate && !date)}
        onClick={() => { if (extra && window.confirm(`Vas a sumar ${money((extra.precio as number) * n, extra.currency)} al total y al saldo de esta reserva por "${extra.nombre}". No se registra ningún pago. ¿Confirmás?`)) add.mutate({ extra: { id: extra.id as string, precio: extra.precio ?? null }, qty: n, date: needDate ? date : null, note: note.trim() || null }); }}>Agregar y sumar al saldo</Button>
    </div>}
    {message && <p role="status">{message}</p>}
  </div>;
}
