import { useEffect, useRef, useState } from 'react';
import { isSanLuisEvent, sanLuisCamps, sanLuisPackages } from '@/lib/sanLuisPreRegistration';
import { assistedRpc } from '@/lib/tripAssistedSale';
import {
  assignableParticipants, assignableRooms, extraPlaceAction, hasExtraPlace, matchesParticipantSearch, physicalPlaces, roomBasePlaces, roomNightOccupancy, roomPeakOccupancy, sharedCapacitySummary,
  sharedGroupLabel, sharedRoomAuditNote, sharedRoomLabel, type SharedParticipant, type SharedRoom, type SharedRooming,
} from '@/lib/sharedTripRooming';
import { supabase } from '@/integrations/supabase/client';
import { useSharedPoolCapacity } from './SharedPoolCapacity';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Check, Home, Loader2, Pencil, RefreshCw, Search, Users, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import MetricCard from './LodgingMetricCard';

/** Pool total and unlinked request holds, read with the admin's own permissions; any failure hides availability instead of guessing. */
async function loadCapacity(poolId?: string): Promise<{ total: number | null; held: number }> {
  if (!poolId) return { total: null, held: 0 };
  const sb = supabase as any;
  const [pool, holds] = await Promise.all([
    sb.from('trip_capacity_pools').select('total_capacity').eq('id', poolId).maybeSingle(),
    sb.from('trip_capacity_holds').select('request_id, people_count').eq('pool_id', poolId).is('released_at', null),
  ]);
  if (pool.error || holds.error || typeof pool.data?.total_capacity !== 'number') return { total: null, held: 0 };
  const rows = (holds.data ?? []) as { request_id: string; people_count: number }[];
  if (rows.length === 0) return { total: pool.data.total_capacity, held: 0 };
  const links = await sb.from('trip_capacity_reservation_links').select('request_id').in('request_id', rows.map(r => r.request_id));
  if (links.error) return { total: null, held: 0 };
  const linked = new Set((links.data ?? []).map((l: { request_id: string }) => l.request_id));
  return { total: pool.data.total_capacity, held: rows.filter(r => !linked.has(r.request_id)).reduce((n, r) => n + (r.people_count || 0), 0) };
}

const fullDate = (d: string) => d.split('-').reverse().join('/');
const shortDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const stayLabel = (p: SharedParticipant) => `${shortDate(p.check_in)} – ${shortDate(p.check_out)}`;

export default function SharedTripRooming({ eventId, readOnly = false }: { eventId: string; readOnly?: boolean }) {
  const [data, setData] = useState<SharedRooming | null>(null);
  const [cap, setCap] = useState<{ total: number | null; held: number }>({ total: null, held: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [extra, setExtra] = useState<{ room: SharedRoom; enable: boolean; base: number; reason: string; hotel: boolean; agree: boolean } | null>(null);
  const seq = useRef(0);
  const lock = useRef(false);

  const load = async () => {
    const id = ++seq.current;
    setError('');
    try {
      const result = await assistedRpc('admin_shared_trip_rooming', { p_event_id: eventId }) as SharedRooming;
      if (id !== seq.current) return;
      // Never display a legacy per-room estimate while the new inventory is unavailable.
      const capacity = result.commercial || isSanLuisEvent(eventId)
        ? { total: null, held: 0 }
        : await loadCapacity(result.pool_id);
      if (id !== seq.current) return;
      setCap(capacity);
      setData(result);
    } catch {
      if (id === seq.current) { setData(null); setError('Alojamiento compartido pendiente de habilitación. No se modificó ninguna habitación.'); }
    }
  };
  useEffect(() => { setData(null); void load(); return () => { seq.current++; }; }, [eventId]);

  const run = async (name: string, args: Record<string, unknown>) => {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError('');
    try { await assistedRpc(name, args); await load(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); return false; }
    finally { lock.current = false; setBusy(false); }
  };

  /** Assign, move (roomId set) or remove (roomId null). The server rechecks permission, package group, overlaps and capacity. */
  const place = (p: SharedParticipant, roomId: string | null) => {
    if (!data) return;
    const from = data.rooms.find(r => r.id === p.room_id);
    const to = roomId ? data.rooms.find(r => r.id === roomId) : undefined;
    if (roomId ? !to : !from) return;
    void run('admin_assign_shared_trip_room', { p_reservation_id: p.id, p_room_id: roomId, p_note: sharedRoomAuditNote(from, to) });
  };
  const saveName = async () => {
    if (!editing) return;
    if (await run('admin_rename_shared_trip_room', { p_room_id: editing.id, p_name: editing.value })) setEditing(null);
  };

  const extraReady = !!extra && extra.reason.trim().length >= 10 && (!extra.enable || (extra.hotel && extra.agree));
  const saveExtra = async () => {
    if (!extra || !extraReady) return;
    if (await run('admin_set_shared_trip_room_extra_place', { p_room_id: extra.room.id, p_enable: extra.enable, p_reason: extra.reason.trim(), p_hotel_authorized: extra.enable && extra.hotel, p_participants_agree: extra.enable && extra.agree })) setExtra(null);
  };

  const roomOption = (h: SharedRoom, d: SharedRooming) => `${sharedRoomLabel(h)} (${roomPeakOccupancy(h, d)}/${h.capacity})`;

  const renderRoom = (h: SharedRoom, d: SharedRooming) => {
    const occupants = d.participants.filter(p => p.room_id === h.id);
    const peak = roomPeakOccupancy(h, d);
    const full = peak >= h.capacity;
    const candidates = readOnly ? [] : assignableParticipants(h, d);
    const isEditing = editing?.id === h.id;
    const base = roomBasePlaces(h, d);
    const extraAction = readOnly ? null : extraPlaceAction(h, d);
    const openExtra = (enable: boolean) => setExtra({ room: h, enable, base, reason: '', hotel: false, agree: false });
    const perNight = d.nights.map(n => ({ n, o: roomNightOccupancy(h.id, n, d.participants) }));
    // Per-night detail only when it adds information: Full and Mini guests overlapping on some nights.
    const uneven = new Set(perNight.map(x => x.o)).size > 1;
    return (
      <div key={h.id} data-testid={`room-${h.id}`} className={`rounded-lg border p-2.5 space-y-1.5 ${full ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border bg-background'}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {isEditing ? (
              <div className="flex items-center gap-1">
                <Input aria-label="Nombre o número real de la unidad" value={editing.value} maxLength={60} disabled={busy} autoFocus className="h-8"
                  placeholder="Ej.: Habitación 204"
                  onChange={e => setEditing({ id: h.id, value: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Enter') void saveName(); if (e.key === 'Escape') setEditing(null); }} />
                <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Guardar nombre" disabled={busy} onClick={() => void saveName()}><Check className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Cancelar edición" disabled={busy} onClick={() => setEditing(null)}><X className="h-4 w-4" /></Button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-sm truncate">{sharedRoomLabel(h)}</span>
                <Badge variant="outline" className="text-[10px]">{peak}/{h.capacity}</Badge>
                {full && <Badge className="bg-emerald-500 text-white text-[10px]">Completa</Badge>}
                {!h.real_name?.trim() && <Badge variant="outline" className="text-[10px] text-amber-500 border-amber-500/40">Provisional</Badge>}
                {!readOnly && <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0" aria-label={`Editar nombre real de ${h.name}`} disabled={busy} onClick={() => setEditing({ id: h.id, value: h.real_name ?? '' })}><Pencil className="h-3 w-3" /></Button>}
              </div>
            )}
            {h.real_name?.trim() && !isEditing && <p className="text-[10px] text-muted-foreground truncate">{h.name}</p>}
          </div>
        </div>
        {hasExtraPlace(h, d) && <p className="text-[11px] text-amber-500">{d.commercial
          ? `Esta unidad tiene ${h.capacity} camas. La adicional queda fuera de la venta al liberarse.`
          : `Excepción: ${h.capacity} plazas físicas en esta unidad. Para la venta sigue contando ${base}.`}</p>}
        {uneven && (
          <div className="flex flex-wrap gap-1" aria-label="Ocupación por noche">
            {perNight.map(({ n, o }) => <span key={n} title={`Noche del ${fullDate(n)}: ${o} de ${h.capacity}`} className={`rounded px-1 py-0.5 text-[10px] border ${o >= h.capacity ? 'border-emerald-500/40 text-emerald-500' : o > 0 ? 'border-primary/40 text-primary' : 'border-border text-muted-foreground'}`}>{shortDate(n)} · {o}/{h.capacity}</span>)}
          </div>
        )}
        <div className="space-y-1">
          {occupants.map(p => {
            const others = readOnly ? [] : assignableRooms(p, d);
            return (
              <div key={p.id} className="rounded bg-muted/30 px-2 py-1 text-xs">
                <div className="flex items-center justify-between gap-1">
                  <span className="min-w-0 truncate"><span className="font-medium">{p.name}</span><span className="text-muted-foreground"> · {p.event} · {stayLabel(p)}</span></span>
                  {!readOnly && (
                    <span className="flex items-center gap-1 shrink-0">
                      {others.length > 0 && (
                        <Select value="" disabled={busy} onValueChange={v => place(p, v)}>
                          <SelectTrigger className="h-6 w-24 px-1.5 text-[11px]" aria-label={`Trasladar a ${p.name}`}><SelectValue placeholder="Trasladar" /></SelectTrigger>
                          <SelectContent>{others.map(r => <SelectItem key={r.id} value={r.id}>{roomOption(r, d)}</SelectItem>)}</SelectContent>
                        </Select>
                      )}
                      <Button size="icon" variant="ghost" className="h-5 w-5" aria-label={`Quitar a ${p.name}`} disabled={busy} onClick={() => place(p, null)}><X className="h-3 w-3" /></Button>
                    </span>
                  )}
                </div>
                {p.companions.length > 0 && <p className="text-[10px] text-muted-foreground">Pidió compartir con: {p.companions.join(' · ')}</p>}
              </div>
            );
          })}
          {!full && <p className="text-[10px] text-primary italic">{occupants.length === 0 ? 'Sin ocupantes' : d.commercial ? `${h.capacity - peak} sin asignar en esta unidad` : `${h.capacity - peak} plaza(s) libre(s)`}</p>}
        </div>
        {!readOnly && candidates.length > 0 && (
          <Select value="" disabled={busy} onValueChange={v => { const p = d.participants.find(x => x.id === v); if (p) place(p, h.id); }}>
            <SelectTrigger className="h-7 text-xs" aria-label={`Agregar participante a ${h.name}`}><SelectValue placeholder="Agregar participante…" /></SelectTrigger>
            <SelectContent>{candidates.map(p => <SelectItem key={p.id} value={p.id}>{p.name} · {p.event} · {stayLabel(p)}{p.room_id ? ` (hoy en ${sharedRoomLabel(d.rooms.find(r => r.id === p.room_id)!)})` : ''}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {extraAction === 'enable' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => openExtra(true)}>Habilitar {base + 1} plazas por excepción…</Button>}
        {extraAction === 'revert' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => openExtra(false)}>Volver a {base} plazas…</Button>}
        {extraAction === 'revert_blocked' && <p className="text-[11px] text-muted-foreground">Para volver a {base} plazas, primero trasladá o quitá a una persona: alguna noche tiene más de {base} ocupantes.</p>}
      </div>
    );
  };

  const interim = !!data?.shared && !data.commercial && isSanLuisEvent(eventId);
  const catalog = sanLuisPackages[eventId === sanLuisCamps.full.id ? 'full' : 'mini'];
  const live = useSharedPoolCapacity(eventId, catalog.map(p => p.id), interim);
  const sum = data?.shared ? sharedCapacitySummary(data, cap.total, cap.held) : null;
  if (interim && sum) {
    const byType = [
      ['hotel_doble', catalog[0].id], ['hotel_individual', catalog[1].id],
      ['cabana_3_plazas', catalog[2].id],
    ] as const;
    let places = 0;
    let ready = true;
    for (const [key, id] of byType) {
      const item = live.get(id);
      const group = sum.groups.find(g => g.group_key === key);
      if (!group || item.status !== 'ok') { ready = false; continue; }
      group.free = item.remaining;
      places += item.remaining;
    }
    sum.total = physicalPlaces(data!);
    sum.free = ready ? places : null;
  }
  const typeLabel = (key: string) => data?.commercial && key === 'cabana_3_plazas' ? 'Cabañas' : sharedGroupLabel(key);
  const unassigned = data?.shared ? data.participants.filter(p => !p.room_id) : [];
  const extraUnits = data?.shared ? data.rooms.filter(r => hasExtraPlace(r, data)) : [];
  const groupKeys = data?.shared ? [...new Set([...data.groups.map(g => g.group_key), ...data.rooms.map(r => r.group_key)])] : [];

  return (
    <section className="space-y-4" aria-label="Alojamiento físico compartido">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xl">Full y Mini · alojamiento compartido</h3>
        <Button variant="outline" size="icon" aria-label="Actualizar alojamiento" disabled={busy} onClick={() => void load()}><RefreshCw className="h-4 w-4" /></Button>
      </div>
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
      {!data && !error && <Loader2 className="h-5 w-5 animate-spin" />}
      {data?.shared && sum && <>
        <div className="space-y-2" aria-label="Plazas del inventario compartido">
          <div className={data.commercial ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2' : 'grid grid-cols-3 md:grid-cols-5 gap-2'}>
            <MetricCard label="Plazas Full + Mini" value={sum.total ?? '—'} icon={<Home className="w-4 h-4" />} />
            <MetricCard label="Reservadas" value={sum.reserved} icon={<Users className="w-4 h-4" />} />
            {data.commercial && <MetricCard label="Protegidas" value={sum.protected} color="text-amber-500" />}
            <MetricCard label={interim ? "Disponibles en la web" : "Disponibles para vender"} value={sum.free ?? '—'} color="text-primary" />
            <MetricCard label="Con unidad" value={data.participants.length - unassigned.length} color="text-emerald-500" />
            <MetricCard label="Sin unidad" value={unassigned.length} color={unassigned.length > 0 ? 'text-destructive' : 'text-emerald-500'} />
          </div>
          {!data.commercial && isSanLuisEvent(eventId) && <p role="status" className="text-sm text-amber-500">La web aparta una plaza en doble y deja una plaza de cabaña para consulta. Falta activar el cálculo por noche en el servidor. Verificá la distribución antes de confirmar.</p>}
          {sum.total == null && <p role="alert" className="text-sm text-destructive">No se pudo leer el total de plazas; no se muestra disponibilidad.</p>}
          <p className="text-xs text-muted-foreground">{sum.byEvent.map(e => `${e.event}: ${e.reserved}`).join(' · ') || 'Sin reservas vigentes'}{sum.held > 0 ? ` · ${sum.held} plazas retenidas por solicitudes en revisión` : ''}. Una unidad sin asignar no es una plaza libre: las plazas se descuentan al reservar, no al asignar habitación.</p>
          {data.commercial && sum.protected > 0 && <p className="text-xs text-amber-500">Las plazas protegidas se descuentan del cupo disponible sin contar como reservas.</p>}
          {data.commercial && extraUnits.length > 0 && <p role="note" aria-label="Capacidad física con excepción" className="text-xs text-amber-500">Las camas adicionales por excepción se cuentan solo mientras el grupo original las ocupa. No se ofrecen para nuevas reservas.</p>}
          {!data.commercial && !interim && extraUnits.length > 0 && <p role="note" aria-label="Capacidad física con excepción" className="text-xs text-amber-500">Capacidad física: {physicalPlaces(data)} camas, por {extraUnits.length} unidad con una plaza adicional por excepción ({extraUnits.map(sharedRoomLabel).join(', ')}). Plazas de venta: {sum.total ?? '—'}, sin cambios; la plaza adicional no se ofrece ni abre cupo.</p>}
          <details className="rounded-lg border border-border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Detalle por tipo y por noche</summary>
            <div className="px-3 pb-3 space-y-3">
              <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th className="p-2">Tipo</th><th className="p-2">Unidades</th><th className="p-2">Plazas</th><th className="p-2">Reservadas</th>{data.commercial && <><th className="p-2">Protegidas</th><th className="p-2">Retenidas</th></>}<th className="p-2">Libres</th><th className="p-2">Unidades con asignación</th></tr></thead><tbody>{sum.groups.map(g => <tr className="border-t border-border" key={g.group_key}><td className="p-2">{typeLabel(g.group_key)}</td><td className="p-2">{g.units}</td><td className="p-2">{g.places}</td><td className="p-2">{g.reserved}</td>{data.commercial && <><td className="p-2">{g.protected ?? '—'}</td><td className="p-2">{g.held ?? '—'}</td></>}<td className="p-2">{g.free ?? '—'}</td><td className="p-2">{g.unitsAssigned} de {g.unitsAssigned + g.unitsUnassigned}</td></tr>)}</tbody></table></div>
              <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="p-2 text-left">Noche</th>{data.commercial && <th className="p-2 text-left">Capacidad</th>}<th className="p-2 text-left">Plazas reservadas</th>{data.commercial && <><th className="p-2 text-left">Protegidas</th><th className="p-2 text-left">Retenidas</th></>}<th className="p-2 text-left">Plazas libres</th><th className="p-2 text-left">Sin habitación asignada</th></tr></thead><tbody>{sum.perNight.map(n => <tr className="border-t border-border" key={n.night}><td className="p-2">{fullDate(n.night)}</td>{data.commercial && <td className="p-2">{n.capacity ?? '—'}</td>}<td className="p-2">{n.reserved}</td>{data.commercial && <><td className="p-2">{n.protected ?? '—'}</td><td className="p-2">{n.held ?? '—'}</td></>}<td className="p-2">{n.free ?? '—'}</td><td className="p-2">{n.unassigned}</td></tr>)}</tbody></table></div>
            </div>
          </details>
        </div>

        {!readOnly && <p className="text-xs text-muted-foreground">Cada asignación, traslado o retiro se guarda al instante y queda en el historial a tu nombre, sin constancia de verificación de compañeros.</p>}

        {data.participants.length === 0 && <p className="text-sm text-muted-foreground">No hay participantes vigentes.</p>}
        {data.rooms.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" aria-label="Ir a un tipo de alojamiento">
            {groupKeys.map(key => {
              const g = sum.groups.find(x => x.group_key === key);
              const pend = unassigned.filter(p => p.group_key === key).length;
              return <Button key={key} size="sm" variant="outline" className="h-7 text-xs" onClick={() => document.getElementById(`aloj-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{typeLabel(key)}{g ? ` · ${g.reserved}/${g.places}` : ''}{pend > 0 ? ` · ${pend} sin unidad` : ''}</Button>;
            })}
            {unassigned.length > 0 && <div className="relative w-full sm:ml-auto sm:w-64"><Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" /><Input aria-label="Buscar participante" placeholder="Buscar sin unidad por nombre o camp" value={search} onChange={e => setSearch(e.target.value)} className="h-8 pl-8 text-xs" /></div>}
          </div>
        )}

        {data.rooms.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm">No hay unidades físicas preparadas. El inventario comercial permanece intacto.</p>
            {!readOnly && <Button variant="outline" disabled={busy} onClick={() => { if (window.confirm('¿Preparar una sola distribución interna del inventario confirmado, sin asignar personas?')) void run('admin_prepare_shared_trip_rooms', { p_event_id: eventId }); }}>Preparar unidades internas</Button>}
          </div>
        ) : groupKeys.map(key => {
          const rooms = data.rooms.filter(r => r.group_key === key);
          const g = sum.groups.find(x => x.group_key === key);
          const pending = unassigned.filter(p => p.group_key === key);
          if (rooms.length === 0 && pending.length === 0) return null;
          const shown = pending.filter(p => matchesParticipantSearch(p, search));
          return (
            <div key={key} id={`aloj-${key}`} className="rounded-xl border border-border bg-card/50 p-4 space-y-3 scroll-mt-4" aria-label={`Unidades ${typeLabel(key)}`}>
              <div>
                <h4 className="font-heading font-bold text-sm uppercase tracking-wide flex items-center gap-2">{typeLabel(key)}<Badge variant="outline" className="text-[10px] text-primary border-primary/40">Full + Mini</Badge></h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">{rooms.length} unidad(es){g ? ` · ${g.places} plaza(s) · ${g.reserved} reservada(s) · ${g.free ?? '—'} libre(s) · ${g.unitsAssigned} unidad(es) con ocupantes` : ''}</p>
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Unidades ({rooms.length})</div>
                  {rooms.map(h => renderRoom(h, data))}
                </div>
                <div className="space-y-2" aria-label={`Sin unidad · ${typeLabel(key)}`}>
                  <div className={`text-[10px] uppercase tracking-wider font-semibold ${pending.length > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>Sin unidad ({pending.length})</div>
                  {pending.length === 0 ? <div className="text-xs text-emerald-500 italic p-3 rounded border border-dashed border-emerald-500/30 bg-emerald-500/5">Todas las reservas de este tipo tienen unidad ✓</div>
                    : shown.length === 0 ? <p className="text-xs text-muted-foreground">Ningún participante coincide con la búsqueda.</p>
                    : shown.map(p => {
                      const options = readOnly ? [] : assignableRooms(p, data);
                      return (
                        <div key={p.id} className="rounded-lg border border-destructive/30 bg-background p-2.5 space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap text-xs">
                            <span className="font-medium">{p.name}</span>
                            <Badge variant="outline" className="text-[10px]">{p.event}</Badge>
                            <Badge variant="outline" className="text-[10px]">{stayLabel(p)}</Badge>
                          </div>
                          <p className="text-[10px] text-muted-foreground">{p.package}</p>
                          {p.companions.length > 0 && <p className="text-[10px] text-muted-foreground">Pidió compartir con: <strong>{p.companions.join(' · ')}</strong></p>}
                          {!readOnly && (
                            <Select value="" disabled={busy} onValueChange={v => place(p, v)}>
                              <SelectTrigger className="h-7 text-xs" aria-label={`Asignar unidad a ${p.name}`}><SelectValue placeholder="Asignar a unidad…" /></SelectTrigger>
                              <SelectContent>{options.length === 0 ? <SelectItem value="_none" disabled>No hay unidades con lugar en todas sus noches</SelectItem> : options.map(r => <SelectItem key={r.id} value={r.id}>{roomOption(r, data)}</SelectItem>)}</SelectContent>
                            </Select>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          );
        })}
        <p className="text-[11px] text-muted-foreground">Los códigos internos son provisionales y no corresponden a números del hotel; cuando se conozca el nombre o número real, cargalo con el lápiz de cada unidad. No se agregan unidades ni plazas al inventario confirmado.</p>
      </>}
      <Dialog open={!!extra} onOpenChange={o => { if (!o && !busy) setExtra(null); }}>
        {extra && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{extra.enable ? `Habilitar ${extra.base + 1} plazas en ${sharedRoomLabel(extra.room)}` : `Volver ${sharedRoomLabel(extra.room)} a ${extra.base} plazas`}</DialogTitle>
              <DialogDescription>
                {extra.enable
                  ? `Excepción para una sola unidad. Solo cambia cuántas personas se pueden ubicar en ella: no agrega plazas de venta, no cambia paquetes, precios ni cupos, y no asigna a nadie.`
                  : `La unidad vuelve a su capacidad confirmada. Solo se permite si ninguna noche tiene más de ${extra.base} ocupantes.`}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="extra-reason" className="text-sm font-medium">Motivo (obligatorio)</label>
                <Textarea id="extra-reason" value={extra.reason} maxLength={500} disabled={busy} placeholder="Ej.: grupo de cuatro que pidió compartir cabaña; hotel confirmó por mail del …" onChange={e => setExtra({ ...extra, reason: e.target.value })} />
              </div>
              {extra.enable && <>
                <label className="flex items-start gap-2 text-sm"><Checkbox checked={extra.hotel} disabled={busy} onCheckedChange={v => setExtra({ ...extra, hotel: v === true })} aria-label="El hotel autorizó la plaza adicional" /><span>Confirmo que el hotel autorizó {extra.base + 1} personas en esta unidad.</span></label>
                <label className="flex items-start gap-2 text-sm"><Checkbox checked={extra.agree} disabled={busy} onCheckedChange={v => setExtra({ ...extra, agree: v === true })} aria-label="Los participantes acuerdan compartir" /><span>Confirmo que las {extra.base + 1} personas acordaron compartirla.</span></label>
                <p className="text-xs text-muted-foreground">Queda registrado como declaración tuya, con tu usuario, fecha y motivo. El sistema no verifica ninguna de las dos cosas.</p>
              </>}
            </div>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setExtra(null)}>Cancelar</Button>
              <Button disabled={busy || !extraReady} onClick={() => void saveExtra()}>{extra.enable ? 'Habilitar excepción' : 'Volver a la capacidad confirmada'}</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
