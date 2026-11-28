import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { Download,Loader2 } from 'lucide-react';
import { consumerRequestInputSchema,consumerReceiptSchema,newConsumerSubmission,type ConsumerReceipt,type ConsumerRequestKind } from '@/lib/tripConsumerRequest';

export default function TripConsumerRequestControls({eventId,accessToken,email:initialEmail='',reference:initialReference=''}:{eventId:string;accessToken?:string;email?:string;reference?:string}) {
 const [kind,setKind]=useState<ConsumerRequestKind|null>(null);const [email,setEmail]=useState(initialEmail);const [reference,setReference]=useState(initialReference);const [message,setMessage]=useState('');
 const [receipt,setReceipt]=useState<ConsumerReceipt|null>(null);const [submission,setSubmission]=useState<ReturnType<typeof newConsumerSubmission>|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);
 const open=(next:ConsumerRequestKind)=>{setKind(next);setReceipt(null);setError(null);setSubmission(newConsumerSubmission());setMessage('');};
 const submit=async()=>{
  if(busy||!kind||!submission)return;
  setBusy(true);setError(null);
  try {
   const input=consumerRequestInputSchema.parse({eventId,kind,email,reference,message});
   const {data,error:e}=await supabase.rpc('submit_event_consumer_request' as any,{p_event_id:input.eventId,p_kind:input.kind,p_email:input.email,p_reference:input.reference,p_message:input.message,p_submission_id:submission.id,p_receipt_secret:submission.secret,p_access_token:accessToken??null});
   if(e)throw new Error(e.message);setReceipt(consumerReceiptSchema.parse(data));
  }catch(e){setError(e instanceof Error?e.message:'No se pudo registrar la solicitud. Podés reintentar.');}finally{setBusy(false);}
 };
 const saveReceipt=()=>{if(!receipt)return;const text=`Ciclismo Reybaud\nConstancia de solicitud de ${kind}\nCódigo: ${receipt.receipt_code}\nRecibida: ${receipt.received_at}\nEstado: ${receipt.status}\nNo acredita reintegro ni deducción.\n`;const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`constancia-${receipt.receipt_code}.txt`;a.click();URL.revokeObjectURL(url);};
 return <div className="flex flex-wrap gap-2">
  <Button variant="outline" size="sm" onClick={()=>open('baja')}>Solicitar baja</Button>
  <Button variant="outline" size="sm" aria-label="Botón de arrepentimiento" onClick={()=>open('arrepentimiento')}>Arrepentimiento</Button>
  <Dialog open={kind!==null} onOpenChange={v=>{if(!v&&!busy)setKind(null);}}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{kind==='baja'?'Solicitar baja':'Arrepentimiento'}</DialogTitle><DialogDescription>Podés dejar tu solicitud sin crear una cuenta. No se realizan deducciones ni reintegros automáticos.</DialogDescription></DialogHeader>
   {receipt?<div role="status" className="space-y-3"><h3 className="font-semibold">Solicitud recibida</h3><p className="text-sm break-all">Constancia: {receipt.receipt_code}</p><p className="text-sm text-muted-foreground">Recibida el {new Date(receipt.received_at).toLocaleString('es-AR')}. Administración verificará el contacto y registrará la respuesta. Conservá esta constancia.</p><Button variant="outline" onClick={saveReceipt}><Download className="h-4 w-4"/>Guardar constancia</Button></div>:<div className="space-y-4">
    <div className="space-y-1"><Label htmlFor="consumer-email">Email de contacto</Label><Input id="consumer-email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></div>
    <div className="space-y-1"><Label htmlFor="consumer-reference">Referencia de solicitud o reserva (opcional)</Label><Input id="consumer-reference" value={reference} maxLength={150} onChange={e=>setReference(e.target.value)} disabled={busy}/></div>
    <div className="space-y-1"><Label htmlFor="consumer-message">Comentario (opcional)</Label><Textarea id="consumer-message" value={message} maxLength={2000} onChange={e=>setMessage(e.target.value)} disabled={busy}/></div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button onClick={()=>void submit()} disabled={busy||!email.trim()} className="w-full">{busy?<Loader2 className="h-4 w-4 animate-spin"/>:'Registrar solicitud'}</Button>
   </div>}
  </DialogContent></Dialog>
 </div>;
}
