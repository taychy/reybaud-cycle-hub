import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { formatPrice } from '@/lib/currency';
import {
  JERSEY_SIZES, PELOTONES, REQUEST_STATUS_LABEL, buildCampPrepPayload, canRequestExtra, extraNightHint, extraPriceLabel, formatCampDate, getCampPrep,
  isCampPrepUnavailable, mealDatesAvailable, requestCampExtra, saveCampPrep, withdrawCampExtra, editCampExtraRequest, manageCampExtra, isSanLuisJanuaryCamp, isActiveRequest, type CampRequest, type CampExtra, type CampPrep, type CampPrepFields,
} from '@/lib/tripCampPrep';

const fmt = (n: number, c: string) => formatPrice(n, c as never);
const selectClass = 'h-10 rounded-md border border-input bg-background px-3 text-sm';

/** Individual camp preparation for the holder of ONE assisted reservation: signed in, or an external participant on their own private link (accessToken). */
export default function TripCampPrep({ reservationId, accessToken, onRefresh }: { reservationId: string; accessToken?: string; onRefresh?: () => void }) {
  const qc = useQueryClient();
  const tk: [string] | [] = accessToken ? [accessToken] : [];
  const key = ['trip-camp-prep', reservationId, accessToken ? 'guest' : 'owner'];
  const query = useQuery({ queryKey: key, queryFn: () => getCampPrep(reservationId, ...tk), retry: false });
  const [fields, setFields] = useState<CampPrepFields>({});
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => { if (query.data) setFields(query.data.prep as CampPrepFields); }, [query.data]);
  const direct = !!query.data && isSanLuisJanuaryCamp(query.data.event_id);
  const done = (text: string, financial = false) => (data: CampPrep) => {
    qc.setQueryData(key, data); setMessage(text);
    if (financial) {
      void qc.invalidateQueries({ queryKey: ['trip-camp-extras-report'] });
      void qc.invalidateQueries({ queryKey: ['trip-camp-extras-admin'] });
      void qc.invalidateQueries({ queryKey: ['trip-extras-summary', reservationId] });
      onRefresh?.();
    }
  };
  const failed = (fallback: string) => (e: Error) => { setMessage(e.message || fallback); void query.refetch(); };
  const save = useMutation({
    mutationFn: () => saveCampPrep(reservationId, buildCampPrepPayload(fields, !!query.data?.extra_night_date), ...tk),
    onSuccess: done('Ficha guardada.'), onError: (e: Error) => setMessage(e.message || 'No pudimos guardar.'),
  });
  const ask = useMutation({
    mutationFn: (v: { item: CampExtra; qty: number; date: string | null }) => direct ? manageCampExtra(reservationId, "add", { addonId: v.item.id, qty: v.qty, price: v.item.precio, date: v.date }, ...tk) : requestCampExtra(reservationId, v.item, v.qty, v.date, ...tk),
    onSuccess: done(direct ? 'Extra contratado. Total y saldo actualizados.' : 'Pedido enviado. No suma a tu saldo: administración confirma disponibilidad.', direct), onError: failed('No pudimos enviar el pedido.'),
  });
  const withdraw = useMutation({
    mutationFn: (requestId: string) => direct ? manageCampExtra(reservationId, "remove", { requestId }, ...tk) : withdrawCampExtra(reservationId, requestId, ...tk),
    onSuccess: done(direct ? 'Extra retirado. Total y saldo actualizados.' : 'Pedido retirado.', direct), onError: failed('No pudimos retirar el pedido.'),
  });

  const edit = useMutation({
    mutationFn: (v: { r: CampRequest; qty: number; date: string | null }) => direct ? manageCampExtra(reservationId, "edit", { requestId: v.r.id, qty: v.qty, price: v.r.unit_price, date: v.date }, ...tk) : editCampExtraRequest(reservationId, v.r, v.qty, v.date, ...tk),
    onSuccess: (data) => { done(direct ? 'Extra actualizado. Total y saldo al día.' : 'Pedido modificado, pendiente de confirmación.', direct)(data); setEditing(null); },
    onError: failed('No pudimos modificar el pedido.'),
  });
  const refresh = async () => { await query.refetch(); onRefresh?.(); };
  if (query.isLoading) return <p role="status" className="text-sm">Cargando “Preparar mi camp”…</p>;
  // On a private link the form only exists for trips and reservations the server scopes to this link.
  if (query.error && accessToken && /no autorizado/i.test((query.error as Error).message ?? '')) return null;
  if (query.error) return <section aria-label="Preparar mi camp" className="border border-border rounded-lg p-4 text-sm">
    <h3 className="text-xl mb-1">Preparar mi camp</h3>
    <p>{isCampPrepUnavailable(query.error) ? 'Muy pronto vas a poder completar tu ficha del camp desde acá.' : 'No pudimos abrir tu ficha. Si la reserva no está a tu nombre, consultá a administración.'}</p>
    <Button size="sm" variant="outline" onClick={() => void refresh()}>Reintentar</Button>
  </section>;
  const data = query.data!;
  const ro = !data.editable;
  const busy = ask.isPending || withdraw.isPending || edit.isPending;
  const set = (k: keyof CampPrepFields, v: string | boolean) => setFields(prev => ({ ...prev, [k]: v }));
  const text = (k: keyof CampPrepFields, label: string, type = 'text') => <div className="space-y-1">
    <Label htmlFor={`cp-${k}`}>{label}</Label>
    <Input id={`cp-${k}`} type={type} maxLength={300} disabled={ro} value={(fields[k] as string) ?? ''} onChange={e => set(k, e.target.value)} />
  </div>;
  const select = (k: 'jersey' | 'peloton', label: string, options: readonly { value: string; label: string }[]) => <div className="space-y-1">
    <Label htmlFor={`cp-${k}`}>{label}</Label>
    <select id={`cp-${k}`} disabled={ro} className={`w-full ${selectClass}`} value={fields[k] ?? ''} onChange={e => set(k, e.target.value)}>
      <option value="">Elegí…</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </div>;
  return <section aria-label="Preparar mi camp" className="border border-border rounded-lg p-4 space-y-4">
    <div><h3 className="text-2xl">Preparar mi camp</h3><p className="text-xs text-muted-foreground">{direct ? 'Elegí y contratá tus extras desde tu reserva.' : 'Completá tu ficha y gestioná tus extras. Los pedidos pendientes no generan cobros.'}</p></div>
    {ro && <p role="status" className="text-sm">Esta reserva no admite cambios.</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {select('jersey', 'Talle de jersey', JERSEY_SIZES.map(s => ({ value: s, label: s })))}
      {select('peloton', 'Pelotón', PELOTONES)}
      {text('dieta', 'Alimentación (vegetariana, sin TACC…)')}
      {text('alergias', 'Alergias')}
      {text('emergencia_nombre', 'Contacto de emergencia')}
      {text('emergencia_telefono', 'Teléfono de emergencia', 'tel')}
      {text('habitacion_preferencia', 'Preferencias de habitación')}
    </div>
    <label className="flex items-start gap-2 text-sm"><Checkbox disabled={ro} checked={!!fields.bici_transporte_interes} onCheckedChange={v => set('bici_transporte_interes', v === true)} />
      <span>Me interesa el transporte de bicicleta <span className="text-muted-foreground">(solo interés, sin cobro)</span></span></label>
    {data.extra_night_date && <label className="flex items-start gap-2 text-sm"><Checkbox disabled={ro} checked={!!fields.noche_extra_interes} onCheckedChange={v => set('noche_extra_interes', v === true)} />
      <span>Me interesa la noche previa del {formatCampDate(data.extra_night_date)} <span className="text-muted-foreground">({extraNightHint(data.extras)})</span></span></label>}
    {!ro && <Button onClick={() => save.mutate()} disabled={save.isPending}>Guardar mi ficha</Button>}

    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Extras</h4><Button size="sm" variant="outline" disabled={query.isFetching || busy || save.isPending} onClick={() => void refresh()}>Actualizar</Button></div>
      {data.extras.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay extras habilitados para tu paquete.</p> :
        <ul className="space-y-2">{data.extras.map(item => <ExtraRow key={item.id} item={item} data={data} busy={busy} direct={direct}
          onAsk={(qty, date) => { if (!direct || window.confirm(`¿Contratar ${item.nombre} por ${fmt((item.precio ?? 0) * qty, item.currency)}? Se suma al saldo de tu reserva.`)) ask.mutate({ item, qty, date }); }} />)}</ul>}
    </div>

    {data.requests.some(r => r.status === 'cargada') && <div className="text-sm space-y-1"><p className="font-medium">Extras incorporados a tu reserva</p>{Array.from(new Set(data.requests.filter(r => r.status === 'cargada').map(r => r.currency))).map(c => <p key={c}>{fmt(data.requests.filter(r => r.status === 'cargada' && r.currency === c).reduce((n, r) => n + r.unit_price * r.cantidad, 0), c)}</p>)}</div>}
    {data.requests.length > 0 && <div className="space-y-2">
      <h4 className="font-semibold">{direct ? "Mis extras" : "Mis pedidos"}</h4>
      <ul className="space-y-2" aria-label="Mis pedidos">{data.requests.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border border-border/60 rounded-md p-2 text-sm">
        <div className="min-w-0">
          <p className="font-medium break-words">{r.nombre}{r.service_date ? ` · ${formatCampDate(r.service_date)}` : r.meal_slot ? ' · fecha a confirmar' : ''}{r.cantidad > 1 ? ` ×${r.cantidad}` : ''}</p>
          <p className="text-xs">{fmt(r.unit_price * r.cantidad, r.currency)} · {REQUEST_STATUS_LABEL[r.status]}{r.status === 'rechazada' && r.decision_note ? `: ${r.decision_note}` : ''}</p>
        </div>
        {!ro && (direct ? isActiveRequest(r) : r.status === 'solicitada') && <div className="flex gap-2 flex-wrap">
          {data.extras.some(x => x.id === r.addon_id && (x.per_date || x.max > 1 || (direct && r.status !== 'cargada'))) && <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(editing === r.id ? null : r.id)}>{direct ? (r.status === "cargada" ? "Modificar extra" : "Contratar extra") : "Modificar pedido"}</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (!direct || window.confirm(`¿Quitar ${r.nombre} de tu reserva?`)) withdraw.mutate(r.id); }}>Quitar</Button>
        </div>}
        {!ro && (direct ? isActiveRequest(r) : r.status === 'solicitada') && editing === r.id && <PendingExtraEdit request={r} data={data} busy={busy} direct={direct} onSave={(qty, date) => { if (!direct || window.confirm(`¿Guardar ${r.nombre} por ${fmt(qty * r.unit_price, r.currency)}?`)) edit.mutate({ r, qty, date }); }} />}
      </li>)}</ul>
    </div>}
    <p className="text-xs text-muted-foreground">{direct ? 'Al contratar o modificar un extra, se actualiza el total y el saldo de tu reserva. Las cuotas del paquete conservan sus vencimientos; si el extra ya está pagado, administración gestiona la devolución.' : 'Pedir un extra no suma a tu saldo ni cambia tus cuotas: administración confirma disponibilidad y precio antes de agregarlo, y te avisa cómo sigue.'}</p>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}

function ExtraRow({ item, data, busy, direct, onAsk }: { item: CampExtra; data: CampPrep; busy: boolean; direct: boolean; onAsk: (qty: number, date: string | null) => void }) {
  const dates = item.per_date ? mealDatesAvailable(item, data) : [];
  const [date, setDate] = useState('');
  const [qty, setQty] = useState(1);
  const chosen = dates.includes(date) ? date : '';
  const can = canRequestExtra(item, data);
  return <li className="border border-border/60 rounded-md p-2 text-sm space-y-2">
    <div className="min-w-0"><p className="font-medium break-words">{item.nombre}</p>
      {item.descripcion && <p className="text-xs text-muted-foreground break-words">{item.descripcion}</p>}
      {item.nota && <p className="text-xs text-muted-foreground break-words">{item.nota}</p>}
      <p className="text-xs">{extraPriceLabel(item, fmt)}{item.fixed_date ? ` · ${formatCampDate(item.fixed_date)}` : ''}</p></div>
    {can && <div className="flex flex-wrap items-center gap-2">
      {item.per_date && <select aria-label={`Fecha para ${item.nombre}`} className={selectClass} value={chosen} onChange={e => setDate(e.target.value)}>
        <option value="">Elegí la fecha…</option>{dates.map(d => <option key={d} value={d}>{formatCampDate(d)}</option>)}
      </select>}
      {!item.per_date && item.max > 1 && <select aria-label={`Cantidad de ${item.nombre}`} className={selectClass} value={qty} onChange={e => setQty(Number(e.target.value))}>
        {Array.from({ length: item.max }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
      </select>}
      <Button size="sm" aria-label={`${direct ? "Contratar" : "Pedir"} ${item.nombre}`} disabled={busy || (item.per_date && !chosen)} onClick={() => { onAsk(item.per_date ? 1 : qty, item.per_date ? chosen : null); setDate(''); }}>{direct ? "Contratar" : "Pedir"}</Button>
    </div>}
  </li>;
}

function PendingExtraEdit({ request, data, busy, direct, onSave }: { request: CampRequest; data: CampPrep; busy: boolean; direct: boolean; onSave: (qty: number, date: string | null) => void }) {
  const item = data.extras.find(x => x.id === request.addon_id);
  const [qty, setQty] = useState(request.cantidad);
  const [date, setDate] = useState(request.service_date ?? '');
  if (!item) return null;
  const dates = item.per_date ? mealDatesAvailable(item, { ...data, requests: data.requests.filter(r => r.id !== request.id) }) : [];
  const valid = (item.per_date ? dates.includes(date) : qty >= 1 && qty <= item.max) && (qty !== request.cantidad || date !== (request.service_date ?? '') || (direct && request.status !== 'cargada'));
  return <div className="w-full flex flex-wrap gap-2 items-center">
    {item.per_date ? <select aria-label="Nueva fecha del pedido" className={selectClass} value={date} onChange={e => setDate(e.target.value)}>{dates.map(d => <option key={d} value={d}>{formatCampDate(d)}</option>)}</select> : <select aria-label="Nueva cantidad del pedido" className={selectClass} value={qty} onChange={e => setQty(Number(e.target.value))}>{Array.from({length: item.max}, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}</select>}
    <span>{fmt(qty * request.unit_price, request.currency)}</span><Button size="sm" disabled={busy || !valid} onClick={() => onSave(qty, item.per_date ? date : null)}>{direct && request.status !== "cargada" ? "Contratar" : "Guardar cambio"}</Button>
  </div>;
}
