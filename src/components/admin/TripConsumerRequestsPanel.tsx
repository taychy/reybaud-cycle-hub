import { useEffect,useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
type Row={id:string;kind:string;contact_email:string;reference:string;message:string;identity_state:string;status:string;created_at:string};
export default function TripConsumerRequestsPanel({eventId}:{eventId:string}) {
 const [rows,setRows]=useState<Row[]>([]);const [selected,setSelected]=useState<string|null>(null);const [note,setNote]=useState('');const [status,setStatus]=useState('en_revision');const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);
 const load=async()=>{const {data,error:e}=await supabase.from('event_consumer_requests' as any).select('id,kind,contact_email,reference,message,identity_state,status,created_at').eq('event_id',eventId).order('created_at',{ascending:false}).limit(100);if(e)setError(e.message);else setRows((data??[]) as unknown as Row[]);};
 useEffect(()=>{setRows([]);setSelected(null);void load();},[eventId]);
 const review=async()=>{if(!selected||busy)return;setBusy(true);setError(null);const {error:e}=await supabase.rpc('admin_review_event_consumer_request' as any,{p_request_id:selected,p_status:status,p_note:note,p_reservation_id:null});if(e)setError(e.message);else{setSelected(null);setNote('');await load();}setBusy(false);};
 return <section className="space-y-4"><h2 className="text-lg font-semibold">Bajas y arrepentimiento</h2><p className="text-sm text-muted-foreground">La recepción no cancela reservas ni mueve dinero. Verificá identidad y correspondencia antes de resolver la solicitud por el circuito administrativo.</p>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {rows.length===0?<p className="text-sm text-muted-foreground">Sin solicitudes registradas.</p>:rows.map(r=><div key={r.id} className="border-b border-border py-3 space-y-2"><p className="font-medium">{r.kind==='baja'?'Baja':'Arrepentimiento'} · {r.status}</p><p className="text-sm break-all">{r.contact_email}</p><p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString('es-AR')} · Identidad: {r.identity_state==='pendiente'?'por verificar':r.identity_state.replace(/_/g,' ')}</p>{r.reference&&<p className="text-sm break-all">Referencia: {r.reference}</p>}{r.message&&<p className="text-sm whitespace-pre-line">{r.message}</p>}<Button variant="outline" size="sm" onClick={()=>{setSelected(r.id);setNote('');}}>Registrar revisión</Button>
 {selected===r.id&&<div className="space-y-2"><Label>Resultado</Label><Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="en_revision">En revisión</SelectItem><SelectItem value="cerrada">Respuesta registrada · cerrar</SelectItem></SelectContent></Select><Label htmlFor={`review-${r.id}`}>Constancia de revisión y respuesta</Label><Textarea id={`review-${r.id}`} value={note} onChange={e=>setNote(e.target.value)}/><Button onClick={()=>void review()} disabled={busy||note.trim().length<3}>Guardar revisión · sin mover dinero</Button></div>}
 </div>)}
 </section>;
}
