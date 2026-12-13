import { useState } from 'react';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { assistedReceiptSchema, assistedRpc, type AssistedReceipt } from '@/lib/tripAssistedSale';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TripAssistedReceipt from './TripAssistedReceipt';

export default function TripParticipantRecovery() {
  const [id,setId]=useState(''); const [secret,setSecret]=useState(''); const [receipt,setReceipt]=useState<AssistedReceipt|null>(null); const [error,setError]=useState(''); const [busy,setBusy]=useState(false); const [payAuth,setPayAuth]=useState<Record<string,string>|undefined>();
  const read=async()=>{if(busy)return;setBusy(true);setError('');setReceipt(null);try{if(!z.string().uuid().safeParse(id.trim()).success||!/^[a-f0-9]{64}$/.test(secret))throw new Error();setReceipt(assistedReceiptSchema.parse(await assistedRpc('get_trip_participant_receipt',{p_reservation_id:id.trim(),p_secret:secret})));setPayAuth({secret});setSecret('');}catch{setError('Acceso inválido o vencido. Solicitá a administración una verificación individual; el email declarado no permite recuperar la reserva.');}finally{setBusy(false);}};
  return <section className="space-y-4" aria-label="Recuperar mi reserva"><h2 className="text-2xl">Consultar mi reserva</h2><Button asChild variant="outline"><Link to="/eventos">Mis eventos · cuenta verificada</Link></Button><p className="text-sm text-muted-foreground">Si perdiste el enlace, administración puede verificar tu identidad y entregarte un acceso individual de 7 días.</p>
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();void read();}}><div><Label htmlFor="participant-id">Identificador individual entregado por administración</Label><Input id="participant-id" value={id} onChange={e=>setId(e.target.value)} autoComplete="off" disabled={busy}/></div><div><Label htmlFor="participant-code">Código privado</Label><Input id="participant-code" type="password" value={secret} onChange={e=>setSecret(e.target.value)} autoComplete="off" maxLength={64} disabled={busy}/></div><Button disabled={busy||!id||!secret} type="submit">Consultar estado individual</Button></form>{error&&<p className="text-destructive text-sm" role="alert">{error}</p>}{receipt&&<TripAssistedReceipt receipt={receipt} allowPay payAuth={payAuth}/>}
  </section>;
}