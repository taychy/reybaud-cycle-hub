import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { formatPrice } from '@/lib/currency';
import {
  JERSEY_SIZES, PELOTONES, buildCampPrepPayload, extraPriceLabel, getCampPrep, isCampPrepUnavailable,
  saveCampPrep, setCampExtra, type CampExtra, type CampPrepFields,
} from '@/lib/tripCampPrep';

const fmt = (n: number, c: string) => formatPrice(n, c as never);

/** Individual camp preparation for the signed-in holder of ONE assisted reservation. */
export default function TripCampPrep({ reservationId }: { reservationId: string }) {
  const qc = useQueryClient();
  const key = ['trip-camp-prep', reservationId];
  const query = useQuery({ queryKey: key, queryFn: () => getCampPrep(reservationId), retry: false });
  const [fields, setFields] = useState<CampPrepFields>({});
  const [message, setMessage] = useState('');
  useEffect(() => { if (query.data) setFields(query.data.prep as CampPrepFields); }, [query.data]);
  const save = useMutation({
    mutationFn: () => saveCampPrep(reservationId, buildCampPrepPayload(fields, !!query.data?.extra_night_date)),
    onSuccess: data => { qc.setQueryData(key, data); setMessage('Guardado.'); },
    onError: (e: Error) => setMessage(e.message || 'No pudimos guardar.'),
  });
  const extra = useMutation({
    mutationFn: ({ item, qty }: { item: CampExtra; qty: number }) => setCampExtra(reservationId, item, qty),
    onSuccess: data => { qc.setQueryData(key, data); setMessage('Pedido actualizado.'); },
    onError: (e: Error) => { setMessage(e.message || 'No pudimos actualizar el extra.'); void query.refetch(); },
  });

  if (query.isLoading) return <p role="status" className="text-sm">Cargando “Preparar mi camp”…</p>;
  if (query.error) return <section aria-label="Preparar mi camp" className="border border-border rounded-lg p-4 text-sm">
    <h3 className="text-xl mb-1">Preparar mi camp</h3>
    <p>{isCampPrepUnavailable(query.error) ? 'Muy pronto vas a poder completar tu ficha del camp desde acá.' : 'No pudimos abrir tu ficha. Si la reserva no está a tu nombre, consultá a administración.'}</p>
  </section>;
  const data = query.data!;
  const ro = !data.editable;
  const set = (k: keyof CampPrepFields, v: string | boolean) => setFields(prev => ({ ...prev, [k]: v }));
  const text = (k: keyof CampPrepFields, label: string, type = 'text') => <div className="space-y-1">
    <Label htmlFor={`cp-${k}`}>{label}</Label>
    <Input id={`cp-${k}`} type={type} maxLength={300} disabled={ro} value={(fields[k] as string) ?? ''} onChange={e => set(k, e.target.value)} />
  </div>;
  const select = (k: 'jersey' | 'peloton', label: string, options: readonly { value: string; label: string }[]) => <div className="space-y-1">
    <Label htmlFor={`cp-${k}`}>{label}</Label>
    <select id={`cp-${k}`} disabled={ro} className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={fields[k] ?? ''} onChange={e => set(k, e.target.value)}>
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
      <span>Me interesa el transporte de bicicleta <span className="text-muted-foreground">(solo interés; precio a confirmar)</span></span></label>
    {data.extra_night_date && <label className="flex items-start gap-2 text-sm"><Checkbox disabled={ro} checked={!!fields.noche_extra_interes} onCheckedChange={v => set('noche_extra_interes', v === true)} />
      <span>Me interesa la noche extra del {data.extra_night_date.split('-').reverse().join('/')} <span className="text-muted-foreground">(consulta, sin cobro)</span></span></label>}
    {!ro && <Button onClick={() => save.mutate()} disabled={save.isPending}>Guardar mi ficha</Button>}
    <div className="space-y-2">
      <h4 className="font-semibold">Extras</h4>
      {data.extras.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay extras para tu paquete.</p> :
        <ul className="space-y-2">{data.extras.map(item => {
          const req = data.requests[item.id];
          const canAsk = !ro && (item.state === 'disponible' || item.state === 'a_cotizar') && item.contratado === 0;
          return <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border border-border/60 rounded-md p-2 text-sm">
            <div className="min-w-0"><p className="font-medium">{item.nombre}</p>{item.descripcion && <p className="text-xs text-muted-foreground">{item.descripcion}</p>}
              <p className="text-xs">{extraPriceLabel(item, fmt)}{item.contratado > 0 ? ' · ya en tu reserva' : req ? (req.kind === 'priced' ? ' · pedido enviado, administración lo confirma' : ' · interés registrado, sin cargo') : ''}</p></div>
            {canAsk && <Button size="sm" variant={req ? 'outline' : 'default'} disabled={extra.isPending} onClick={() => extra.mutate({ item, qty: req ? 0 : 1 })}>
              {req ? 'Quitar' : item.state === 'a_cotizar' ? 'Me interesa' : 'Pedir'}</Button>}
          </li>;
        })}</ul>}
      <p className="text-xs text-muted-foreground">Los pedidos no suman a tu saldo: administración confirma disponibilidad y precio antes de agregarlos.</p>
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
