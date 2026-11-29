import { useState } from 'react';
import { assistedRpc, newAssistedAccess, type AssistedReceipt } from '@/lib/tripAssistedSale';
import { hashParticipantSecret } from '@/lib/sharedTripRooming';
import AlumnoPicker, { type AlumnoLite } from './AlumnoPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function AssistedParticipantAccess({ receipt }: { receipt: AssistedReceipt }) {
  const [id,setId]=useState('');const [student,setStudent]=useState<AlumnoLite|null>(null);const [document,setDocument]=useState('');const [note,setNote]=useState('');const [verified,setVerified]=useState(false);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [error,setError]=useState('');
  const run=async(link:boolean)=>{if(busy||!verified)return;setBusy(true);setMessage('');setError('');try{
    if(link){if(!student)return;await assistedRpc('admin_link_trip_verified_student',{p_reservation_id:id,p_alumno_id:student.id,p_document:document,p_note:note});setMessage('Vinculación individual registrada en la ficha existente. Contrato y pagos conservados.');}
    else {const {secret}=newAssistedAccess();await assistedRpc('admin_reissue_trip_participant_access',{p_reservation_id:id,p_hash:await hashParticipantSecret(secret),p_note:note});try{await navigator.clipboard.writeText(`Consultar en ${window.location.origin}/san-luis-2027\nIdentificador individual: ${id}\nCódigo privado: ${secret}`);setMessage('Acceso individual copiado para entrega privada manual; vence en 7 días. El código anterior quedó revocado.');}catch{setError('Acceso generado pero no se pudo copiar. Volvé a emitirlo; no se enviaron mensajes.');}}
    setVerified(false);
  }catch(e){setError(e instanceof Error?e.message:'No se pudo completar la verificación');}finally{setBusy(false);}};
  return <section className="border-t border-border pt-4 space-y-3"><h3 className="font-semibold">Acceso e identidad individual</h3><Select value={id} onValueChange={v=>{setId(v);setVerified(false);setStudent(null);setDocument('');setMessage('');setError('');}} disabled={busy}><SelectTrigger><SelectValue placeholder="Elegir participante verificado"/></SelectTrigger><SelectContent>{receipt.reservations.map(r=><SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select>
    <Label htmlFor="participant-proof">Constancia de identidad y autorización individual *</Label><Textarea id="participant-proof" value={note} onChange={e=>{setNote(e.target.value);setVerified(false);}} disabled={busy}/><div className="flex items-start gap-3"><Checkbox id="participant-verified" checked={verified} onCheckedChange={v=>setVerified(v===true)} disabled={busy}/><Label htmlFor="participant-verified">Verifiqué personalmente identidad y autorización de esta persona; no me basé solamente en el email declarado.</Label></div>
    <Button variant="outline" disabled={busy||!id||!verified||note.trim().length<10} onClick={()=>void run(false)}>Reemitir acceso individual · copiar para entrega privada</Button>
    <p className="text-xs text-muted-foreground">No envía comunicaciones ni entrega acceso a los demás participantes. La reemisión no vincula clientes ni acepta condiciones.</p>
    <Label>Ficha existente, solo si corresponde a esta persona</Label><AlumnoPicker value={student} onChange={a=>{setStudent(a);setVerified(false);}}/><Label htmlFor="participant-document">Documento cotejado con la ficha verificada</Label><Input id="participant-document" value={document} onChange={e=>{setDocument(e.target.value);setVerified(false);}} disabled={busy}/><Button variant="outline" disabled={busy||!id||!student||!verified||note.trim().length<10||document.replace(/\D/g,'').length<7} onClick={()=>void run(true)}>Vincular a ficha verificada · sin crear cliente</Button>{message&&<p role="status" className="text-sm">{message}</p>}{error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
  </section>;
}