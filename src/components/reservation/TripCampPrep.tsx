import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { formatPrice } from '@/lib/currency';
import {
  JERSEY_SIZES, PELOTONES, REQUEST_STATUS_LABEL, buildCampPrepPayload, canRequestExtra, extraNightHint, extraPriceLabel, formatCampDate, getCampPrep,
  isCampPrepUnavailable, mealDatesAvailable, requestCampExtra, saveCampPrep, withdrawCampExtra, type CampExtra, type CampPrep, type CampPrepFields,
} from '@/lib/tripCampPrep';

const fmt = (n: number, c: string) => formatPrice(n, c as never);
const selectClass = 'h-10 rounded-md border border-input bg-background px-3 text-sm';

/** Individual camp preparation for the holder of ONE assisted reservation: signed in, or an external participant on their own private link (accessToken). */
export default function TripCampPrep({ reservationId, accessToken }: { reservationId: string; accessToken?: string }) {
  const qc = useQueryClient();
  const tk: [string] | [] = accessToken ? [accessToken] : [];
  const key = ['trip-camp-prep', reservationId, accessToken ? 'guest' : 'owner'];
  const query = useQuery({ queryKey: key, queryFn: () => getCampPrep(reservationId, ...tk), retry: false });
  const [fields, setFields] = useState<CampPrepFields>({});
  const [message, setMessage] = useState('');
  useEffect(() => { if (query.data) setFields(query.data.prep as CampPrepFields); }, [query.data]);
  const done = (text: string) => (data: CampPrep) => { qc.setQueryData(key, data); setMessage(text); };
  const failed = (fallback: string) => (e: Error) => { setMessage(e.message || fallback); void query.refetch(); };
  const save = useMutation({
    mutationFn: () => saveCampPrep(reservationId, buildCampPrepPayload(fields, !!query.data?.extra_night_date), ...tk),
    onSuccess: done('Ficha guardada.'), onError: (e: Error) => setMessage(e.message || 'No pudimos guardar.'),
  });
  const ask = useMutation({
    mutationFn: (v: { item: CampExtra; qty: number; date: string | null }) => requestCampExtra(reservationId, v.item, v.qty, v.date, ...tk),
    onSuccess: done('Pedido enviado. No suma a tu saldo: administración confirma disponibilidad.'), onError: failed('No pudimos enviar el pedido.'),
  });
  const withdraw = useMutation({
    mutationFn: (requestId: string) => withdrawCampExtra(reservationId, requestId, ...tk),
    onSuccess: done('Pedido retirado.'), onError: failed('No pudimos retirar el pedido.'),
  });

  if (query.isLoading) return <p role="status" className="text-sm">Cargando “Preparar mi camp”…</p>;
  // On a private link the form only exists for trips and reservations the server scopes to this link.
  if (query.error && accessToken && /no autorizado/i.test((query.error as Error).message ?? '')) return null;
  if (query.error) return <section aria-label="Preparar mi camp" className="border border-border rounded-lg p-4 text-sm">
    <h3 className="text-xl mb-1">Preparar mi camp</h3>
    <p>{isCampPrepUnavailable(query.error) ? 'Muy pronto vas a poder completar tu ficha del camp desde acá.' : 'No pudimos abrir tu ficha. Si la reserva no está a tu nombre, consultá a administración.'}</p>
  </section>;
  const data = query.data!;
  const ro = !data.editable;
  const busy = ask.isPending || withdraw.isPending;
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
    <div><h3 className="text-2xl">Preparar mi camp</h3><p className="text-xs text-muted-foreground">Solo vos ves y editás esta ficha. Nada de lo que marques acá genera cobros.</p></div>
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
      <h4 className="font-semibold">Extras</h4>
      {data.extras.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay extras habilitados para tu paquete.</p> :
        <ul className="space-y-2">{data.extras.map(item => <ExtraRow key={item.id} item={item} data={data} busy={busy}
          onAsk={(qty, date) => ask.mutate({ item, qty, date })} />)}</ul>}
    </div>

    {data.requests.length > 0 && <div className="space-y-2">
      <h4 className="font-semibold">Mis pedidos</h4>
      <ul className="space-y-2" aria-label="Mis pedidos">{data.requests.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border border-border/60 rounded-md p-2 text-sm">
        <div className="min-w-0">
          <p className="font-medium break-words">{r.nombre}{r.service_date ? ` · ${formatCampDate(r.service_date)}` : r.meal_slot ? ' · fecha a confirmar' : ''}{r.cantidad > 1 ? ` ×${r.cantidad}` : ''}</p>
          <p className="text-xs">{fmt(r.unit_price * r.cantidad, r.currency)} · {REQUEST_STATUS_LABEL[r.status]}{r.status === 'rechazada' && r.decision_note ? `: ${r.decision_note}` : ''}</p>
        </div>
        {!ro && r.status === 'solicitada' && <Button size="sm" variant="outline" disabled={busy} onClick={() => withdraw.mutate(r.id)}>Quitar</Button>}
      </li>)}</ul>
    </div>}
    <p className="text-xs text-muted-foreground">Pedir un extra no suma a tu saldo ni cambia tus cuotas: administración confirma disponibilidad y precio antes de agregarlo, y te avisa cómo sigue.</p>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}

function ExtraRow({ item, data, busy, onAsk }: { item: CampExtra; data: CampPrep; busy: boolean; onAsk: (qty: number, date: string | null) => void }) {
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
      <Button size="sm" aria-label={`Pedir ${item.nombre}`} disabled={busy || (item.per_date && !chosen)} onClick={() => { onAsk(item.per_date ? 1 : qty, item.per_date ? chosen : null); setDate(''); }}>Pedir</Button>
    </div>}
  </li>;
}
