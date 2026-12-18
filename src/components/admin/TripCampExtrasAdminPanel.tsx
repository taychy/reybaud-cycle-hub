import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatPrice } from '@/lib/currency';
import TripCampPrepAdminSummary from './TripCampPrepAdminSummary';
import {
  campDates, confirmChargeCampExtra, decideCampExtra, formatCampDate, getCampEventDates, isCampPrepUnavailable, listCampExtrasAdmin, needsDateToConfirm, priceChanged,
  type AdminCampRequest,
} from '@/lib/tripCampPrep';

const STATUS: Record<AdminCampRequest['status'], string> = {
  solicitada: 'Pendiente de revisión', confirmada: 'Disponibilidad confirmada · sin cargo', rechazada: 'Rechazado', cargada: 'Cargo generado',
};

/** Requests for camp extras, per participant. Confirming availability never charges; charging is a separate, explicit step. */
export default function TripCampExtrasAdminPanel({ eventId }: { eventId: string }) {
  const qc = useQueryClient();
  const key = ['trip-camp-extras-admin', eventId];
  const q = useQuery({ queryKey: key, queryFn: () => listCampExtrasAdmin(eventId), retry: false });
  const range = useQuery({ queryKey: ['trip-camp-event-dates', eventId], queryFn: () => getCampEventDates(eventId), retry: false });
  const [all, setAll] = useState(false);
  const [manage, setManage] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [reject, setReject] = useState<{ id: string; note: string } | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});
  const settle = { onSuccess: () => { setMessage('Listo. El pedido quedó actualizado.'); setReject(null); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['trip-camp-extras-report'] }); void qc.invalidateQueries({ queryKey: ['trip-camp-prep'] }); void qc.invalidateQueries({ queryKey: ['trip-extras-summary'] }); }, onError: (e: Error) => setMessage(e.message || 'No se pudo completar la acción.') };
  const decide = useMutation({ mutationFn: (v: { id: string; action: 'confirmar' | 'rechazar'; note: string | null; date: string | null }) => decideCampExtra(v.id, v.action, v.note, v.date), ...settle });
  const charge = useMutation({ mutationFn: (id: string) => confirmChargeCampExtra(id, null), ...settle });
  const busy = decide.isPending || charge.isPending;

  if (q.isLoading) return <p role="status" className="text-sm">Cargando pedidos de extras…</p>;
  if (q.error) return <p role="status" className="text-sm text-muted-foreground">{isCampPrepUnavailable(q.error) ? 'La gestión de extras del camp todavía no está instalada.' : (q.error as Error).message}</p>;
  const data = q.data!;
  const rows = data.participants.filter(p => all || p.requests.some(r => r.status === 'solicitada' || r.status === 'confirmada'));
  const pending = data.participants.reduce((n, p) => n + p.requests.filter(r => r.status === 'solicitada').length, 0);
  const validDates = campDates(range.data?.start ?? null, range.data?.end ?? null);
  return <section aria-label="Extras del camp" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="text-lg font-semibold">Extras del camp</h3><p className="text-xs text-muted-foreground">{pending} pedido{pending === 1 ? '' : 's'} pendiente{pending === 1 ? '' : 's'} de revisión</p></div>
      <div className="flex gap-1" role="group" aria-label="Filtro de participantes">
        <Button size="sm" variant={all ? 'outline' : 'default'} aria-pressed={!all} onClick={() => setAll(false)}>Con pedidos abiertos</Button>
        <Button size="sm" variant={all ? 'default' : 'outline'} aria-pressed={all} onClick={() => setAll(true)}>Todos</Button>
      </div>
    </div>
    <p className="text-xs border border-border/60 rounded-md p-2">Confirmar un pedido solo registra que hay disponibilidad al precio guardado: <strong>no genera ningún cargo</strong>. {data.financial_enabled ? 'El cargo se genera con un paso aparte y explícito.' : 'La generación de cargos está deshabilitada para este viaje.'}</p>
    {rows.length === 0 ? <p className="text-sm text-muted-foreground">{all ? 'Todavía no hay participantes con reserva.' : 'No hay pedidos abiertos.'}</p> :
      <ul className="space-y-3">{rows.map(p => <li key={p.reservation_id} className="border border-border rounded-lg p-3 space-y-2" aria-label={`Participante ${p.nombre}`}>
        <div className="min-w-0"><p className="font-medium break-words">{p.nombre}{!p.activa && <span className="text-muted-foreground font-normal"> · reserva cancelada o vencida</span>}</p>
          <p className="text-xs text-muted-foreground break-words">{p.paquete ?? 'Sin paquete'} · {p.incluye_gastronomia ? 'almuerzos y cenas incluidos' : 'sin almuerzos ni cenas incluidos'}</p>
          <p className="text-xs break-words">Jersey {String(p.prep.jersey ?? '—')} · Pelotón {p.prep.peloton === 'no_se' ? 'No sé' : String(p.prep.peloton ?? '—')}{p.prep.dieta ? ` · ${String(p.prep.dieta)}` : ''}{p.prep.alergias ? ` · alergias: ${String(p.prep.alergias)}` : ''}{p.prep.bici_transporte_interes ? ' · interés traslado de bici' : ''}{p.prep.noche_extra_interes ? ' · interés noche previa' : ''}</p></div>
        {p.activa && <Button size="sm" variant="outline" onClick={() => setManage(manage === p.reservation_id ? null : p.reservation_id)}>{manage === p.reservation_id ? 'Cerrar gestión' : 'Gestionar extras'}</Button>}
        {manage === p.reservation_id && <TripCampPrepAdminSummary reservationId={p.reservation_id} showErrors />}
        {p.requests.length === 0 ? <p className="text-xs text-muted-foreground">Sin pedidos de extras.</p> :
          <ul className="space-y-2">{p.requests.map(r => {
            const open = r.status === 'solicitada'; const needDate = open && needsDateToConfirm(r); const changed = priceChanged(r);
            const date = dates[r.id] ?? '';
            return <li key={r.id} className="rounded-md border border-border/60 p-2 text-sm space-y-2">
              <div className="min-w-0"><p className="font-medium break-words">{r.nombre}{r.service_date ? ` · ${formatCampDate(r.service_date)}` : r.meal_slot ? ' · sin fecha' : ''} ×{r.cantidad}</p>
                <p className="text-xs">{formatPrice(r.unit_price * r.cantidad, r.currency as never)} al precio registrado · {STATUS[r.status]}{r.decision_note ? ` · ${r.decision_note}` : ''}</p>
                {open && changed && <p role="alert" className="text-xs text-destructive">El precio vigente del extra ya no coincide con el registrado: solo se puede rechazar.</p>}</div>
              {p.activa && (open || r.status === 'confirmada') && <div className="flex flex-wrap items-center gap-2">
                {needDate && <select aria-label={`Fecha de ${r.nombre}`} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={date} onChange={e => setDates(prev => ({ ...prev, [r.id]: e.target.value }))}>
                  <option value="">Fecha del servicio…</option>{validDates.map(d => <option key={d} value={d}>{formatCampDate(d)}</option>)}
                </select>}
                {open && <Button size="sm" disabled={busy || changed || (needDate && !date)} onClick={() => decide.mutate({ id: r.id, action: 'confirmar', note: null, date: needDate ? date : null })}>Confirmar disponibilidad</Button>}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => setReject({ id: r.id, note: '' })}>Rechazar</Button>
                {data.financial_enabled && r.status === 'confirmada' && <Button size="sm" variant="secondary" disabled={busy}
                  onClick={() => { if (window.confirm(`Vas a sumar ${formatPrice(r.unit_price * r.cantidad, r.currency as never)} al saldo de ${p.nombre}. ¿Confirmás?`)) charge.mutate(r.id); }}>Generar cargo</Button>}
              </div>}
              {reject?.id === r.id && <div className="flex flex-wrap items-center gap-2">
                <Input aria-label="Motivo del rechazo" placeholder="Motivo del rechazo (lo ve el participante)" maxLength={300} className="flex-1 min-w-[12rem]" value={reject.note} onChange={e => setReject({ id: r.id, note: e.target.value })} />
                <Button size="sm" variant="destructive" disabled={busy || reject.note.trim().length < 5} onClick={() => decide.mutate({ id: r.id, action: 'rechazar', note: reject.note.trim(), date: null })}>Confirmar rechazo</Button>
                <Button size="sm" variant="ghost" onClick={() => setReject(null)}>Volver</Button>
              </div>}
            </li>;
          })}</ul>}
      </li>)}</ul>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
