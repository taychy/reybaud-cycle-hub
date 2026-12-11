import { useEffect, useRef, useState } from 'react';
import { assistedRpc } from '@/lib/tripAssistedSale';
import { canAssignSharedRoom, roomNightOccupancy, sharedCapacitySummary, sharedGroupLabel, type SharedRooming } from '@/lib/sharedTripRooming';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RefreshCw, Loader2 } from 'lucide-react';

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

export default function SharedTripRooming({ eventId, readOnly = false }: { eventId: string; readOnly?: boolean }) {
  const [data,setData]=useState<SharedRooming|null>(null); const [cap,setCap]=useState<{total:number|null;held:number}>({total:null,held:0}); const [error,setError]=useState(''); const [busy,setBusy]=useState(false); const [note,setNote]=useState(''); const seq=useRef(0); const lock=useRef(false);
  const load=async()=>{const id=++seq.current; setError(''); try { const result=await assistedRpc('admin_shared_trip_rooming',{p_event_id:eventId}) as SharedRooming; if(id!==seq.current)return; setData(result); setCap(await loadCapacity(result.pool_id)); } catch { if(id===seq.current){setData(null);setError('Alojamiento compartido pendiente de habilitación. No se modificó ninguna habitación.');} } };
  useEffect(()=>{setData(null);void load();return()=>{seq.current++;};},[eventId]);
  const run=async(name:string,args:Record<string,unknown>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await assistedRpc(name,args);await load();}catch(e){setError(e instanceof Error?e.message:'No se pudo guardar');}finally{lock.current=false;setBusy(false);}};
  return <section className="space-y-4" aria-label="Alojamiento físico compartido"><div className="flex items-center justify-between gap-3"><h3 className="text-xl">Full y Mini · alojamiento compartido</h3><Button variant="outline" size="icon" aria-label="Actualizar alojamiento" disabled={busy} onClick={()=>void load()}><RefreshCw className="h-4 w-4"/></Button></div>
    <p className="text-sm text-muted-foreground">Códigos provisionales internos, no números del hotel. La asignación es manual; no crea reservas, compañeros ni plazas de venta.</p>
    {error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
    {!data&&!error&&<Loader2 className="h-5 w-5 animate-spin"/>}
    {data?.shared&&<>{(()=>{const sum=sharedCapacitySummary(data,cap.total,cap.held);return <div className="space-y-3" aria-label="Plazas del inventario compartido">
      <div className="grid grid-cols-3 gap-2 text-center"><div className="rounded-md border border-border p-2"><p className="text-2xl font-semibold">{sum.total??'—'}</p><p className="text-xs text-muted-foreground">Plazas compartidas Full + Mini</p></div><div className="rounded-md border border-border p-2"><p className="text-2xl font-semibold">{sum.reserved}</p><p className="text-xs text-muted-foreground">Reservadas (vendidas o pendientes de seña)</p></div><div className="rounded-md border border-border p-2"><p className="text-2xl font-semibold">{sum.free??'—'}</p><p className="text-xs text-muted-foreground">Disponibles para vender</p></div></div>
      {sum.total==null&&<p role="alert" className="text-sm text-destructive">No se pudo leer el total de plazas; no se muestra disponibilidad.</p>}
      <p className="text-xs text-muted-foreground">{sum.byEvent.map(e=>`${e.event}: ${e.reserved}`).join(' · ')||'Sin reservas vigentes'}{sum.held>0?` · ${sum.held} plazas retenidas por solicitudes en revisión`:''}. Una unidad sin asignar no es una plaza libre: las plazas se descuentan al reservar, no al asignar habitación.</p>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th className="p-2">Tipo</th><th className="p-2">Unidades</th><th className="p-2">Plazas</th><th className="p-2">Reservadas</th><th className="p-2">Libres</th><th className="p-2">Unidades con asignación</th></tr></thead><tbody>{sum.groups.map(g=><tr className="border-t border-border" key={g.group_key}><td className="p-2">{sharedGroupLabel(g.group_key)}</td><td className="p-2">{g.units}</td><td className="p-2">{g.places}</td><td className="p-2">{g.reserved}</td><td className="p-2">{g.free}</td><td className="p-2">{g.unitsAssigned} de {g.unitsAssigned+g.unitsUnassigned}</td></tr>)}</tbody></table></div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="p-2 text-left">Noche</th><th className="p-2 text-left">Plazas reservadas</th><th className="p-2 text-left">Plazas libres</th><th className="p-2 text-left">Sin habitación asignada</th></tr></thead><tbody>{sum.perNight.map(n=><tr className="border-t border-border" key={n.night}><td className="p-2">{n.night.split('-').reverse().join('/')}</td><td className="p-2">{n.reserved}</td><td className="p-2">{n.free??'—'}</td><td className="p-2">{n.unassigned}</td></tr>)}</tbody></table></div>
    </div>;})()}
    <h4 className="font-semibold">Unidades internas (códigos provisionales) · ocupación por noche</h4>
    {data.rooms.length===0?<div className="space-y-3"><p className="text-sm">No hay unidades físicas preparadas. El inventario comercial permanece intacto.</p>{!readOnly&&<Button variant="outline" disabled={busy} onClick={()=>{if(window.confirm('¿Preparar una sola distribución interna del inventario confirmado, sin asignar personas?'))void run('admin_prepare_shared_trip_rooms',{p_event_id:eventId});}}>Preparar códigos internos del inventario confirmado</Button>}</div>:<div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th className="text-left p-2">Unidad interna</th>{data.nights.map(n=><th className="p-2" key={n}>{n.split('-').reverse().join('/')}</th>)}</tr></thead><tbody>{data.rooms.map(h=><tr className="border-t border-border" key={h.id}><td className="p-2">{h.name}</td>{data.nights.map(n=><td className="text-center p-2" key={n}>{roomNightOccupancy(h.id,n,data.participants)} / {h.capacity}</td>)}</tr>)}</tbody></table></div>}
    {!readOnly&&<div className="space-y-2"><Label htmlFor="shared-room-note">Constancia de revisión manual de habitación y compañeros *</Label><Textarea id="shared-room-note" value={note} onChange={e=>setNote(e.target.value)} disabled={busy}/></div>}
    {data.participants.length===0?<p className="text-sm text-muted-foreground">No hay participantes vigentes.</p>:data.participants.map(p=><article className="border-t border-border py-3 space-y-2" key={p.id}><h4 className="font-semibold">{p.name}</h4><p className="text-sm text-muted-foreground">{p.event} · {p.package} · {p.check_in.split('-').reverse().join('/')} – {p.check_out.split('-').reverse().join('/')}</p><p className="text-sm">Compañeros en la unidad: {data.participants.filter(x=>p.room_id&&x.room_id===p.room_id&&x.id!==p.id).map(x=>x.name).join(' · ')||'Sin compañeros asignados'}</p>{p.companions.length>0&&<p className="text-xs text-muted-foreground">Solicitudes aceptadas: {p.companions.join(' · ')}</p>}
    {readOnly?<p className="text-sm">{data.rooms.find(h=>h.id===p.room_id)?.name||'Pendiente'}</p>:<Select value={p.room_id??'unassigned'} disabled={busy||note.trim().length<5} onValueChange={v=>void run('admin_assign_shared_trip_room',{p_reservation_id:p.id,p_room_id:v==='unassigned'?null:v,p_note:note})}><SelectTrigger className="w-full"><SelectValue placeholder="Asignar unidad interna"/></SelectTrigger><SelectContent><SelectItem value="unassigned">Sin asignación</SelectItem>{data.rooms.filter(h=>h.id===p.room_id||canAssignSharedRoom(h,p,data)).map(h=><SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>)}</SelectContent></Select>}</article>)}</>}
  </section>;
}