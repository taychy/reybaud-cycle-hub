import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COLONIA_CONTACT_EVENT_ID, contactStatusLabel, individualContactUrl, readContactPeloton } from "@/lib/contactEvent";
import { getPublicEventLink } from "@/lib/eventLinks";
import { formatPrice } from "@/lib/currency";
import { MessageCircle, RefreshCw } from "lucide-react";

interface Row { id: string; package_id: string; reference: string; email: string; phone: string; attendees: { firstName: string; lastName: string }[]; comment: string; status: string; estimated_total: number; currency: string; admin_notes: string; created_at: string; contact_terms: {package_name: string; deposit_amount: number; deposit_currency: string; recipient: string} | null }
interface ExternalConfirmation { request_id: string; amount: number; currency: string; recipient: string; remaining_snapshot: number; verified_at: string; reference: string | null; verification_note: string }
export default function ContactEventRequests({ eventId, title }: { eventId: string; title: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [costs, setCosts] = useState<{ known_costs: { label: string; amount: number; currency: string; basis: string }[]; notes: string } | null>(null);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(""); const [selected, setSelected] = useState<Row | null>(null);
  const [status, setStatus] = useState("en_revision"); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  const [confirmations,setConfirmations] = useState<ExternalConfirmation[]>([]);
  const [packageNames,setPackageNames] = useState<Record<string,string>>({});
  const [canVerify,setCanVerify] = useState(false);
  const [depositRequired,setDepositRequired] = useState(false);
  const [verifying,setVerifying] = useState<Row | null>(null);
  const [amount,setAmount] = useState(""); const [reference,setReference] = useState("");
  const [verifiedCheck,setVerifiedCheck] = useState(false);
  const [history,setHistory] = useState<{action:string;review_note:string;created_at:string}[]>([]);
  const load = async () => {
    setLoading(true); setError("");
    setCanVerify(false);
    const { data, error: failure } = await supabase.from("event_enrollment_requests").select("id,package_id,reference,email,phone,attendees,comment,status,estimated_total,currency,admin_notes,created_at,contact_terms").eq("event_id", eventId).order("created_at", { ascending: false });
    if (failure) setError(failure.message); else setRows((data ?? []) as unknown as Row[]);
    const { data: internal, error: costError } = await supabase.from("event_contact_private_costs" as never).select("known_costs,notes").eq("event_id", eventId).maybeSingle();
    setCosts(internal as unknown as typeof costs); if (costError) setError(costError.message);
    const {data: receipts,error: receiptError} = await supabase.from("event_contact_external_confirmations").select("request_id,amount,currency,recipient,remaining_snapshot,verified_at,reference,verification_note").eq("event_id",eventId);
    setConfirmations((receipts ?? []) as ExternalConfirmation[]); if(receiptError) setError(receiptError.message);
    const {data: packages} = await supabase.from("event_packages").select("id,nombre").eq("event_id",eventId);
    setPackageNames(Object.fromEntries((packages ?? []).map(p => [p.id,p.nombre])));
    const {data: event} = await supabase.from("events").select("metadata,is_active,show_public,estado_publicacion").eq("id",eventId).maybeSingle();
    const deposit = (event?.metadata as {external_deposit?:{required?:boolean;alias?:string;manual_confirmation_enabled?:boolean}} | null)?.external_deposit;
    setDepositRequired(deposit?.required === true);
    setCanVerify(deposit?.required === true && !!event?.is_active && !!event.show_public && event.estado_publicacion==='publicado' && !!deposit?.alias?.trim() && deposit.manual_confirmation_enabled===true);
    setLoading(false);
  };
  useEffect(() => { void load(); }, [eventId]);
  const openReview = async (r:Row) => {
    setSelected(r); setVerifying(null); setStatus(r.status); setNote("");
    const {data,error: failure} = await supabase.from("event_enrollment_request_history").select("action,review_note,created_at").eq("request_id",r.id).order("created_at",{ascending:false});
    setHistory(data ?? []); if(failure) setError(failure.message);
  };
  const verify = async () => {
    if(!verifying || busy || !canVerify || !verifiedCheck || note.trim().length<3) return;
    setBusy(true); setError("");
    const {data,error:failure} = await supabase.rpc("admin_confirm_contact_external_deposit",{
      p_request_id:verifying.id,p_received_amount:Number(amount),p_currency:verifying.contact_terms?.deposit_currency ?? "USD",
      p_recipient:verifying.contact_terms?.recipient ?? "",p_note:note,p_reference:reference || undefined,
    });
    if(failure || !(data as {ok?:boolean} | null)?.ok) setError(failure?.message ?? "No se confirmó la verificación externa.");
    else {setVerifying(null);await load();} setBusy(false);
  };
  const save = async () => {
    if (!selected || busy) return; setBusy(true);
    const { data, error: failure } = await supabase.rpc("admin_review_contact_event_request" as never, { p_request_id: selected.id, p_status: status, p_note: note } as never);
    if (failure || !(data as { ok?: boolean } | null)?.ok) setError(failure?.message ?? "No se confirmó la revisión."); else { setSelected(null); await load(); }
    setBusy(false);
  };
  return <section className="space-y-5">
    <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">Solicitudes de jornada · {rows.length}</h2><Button variant="outline" size="icon" aria-label="Actualizar solicitudes" onClick={() => void load()}><RefreshCw className="w-4 h-4" /></Button></div>
    <p className="text-muted-foreground text-sm">{depositRequired ? "Pendientes contacto/seña. La seña externa solo confirma el lugar cuando administración verifica la recepción por el titular. No es ingreso Reybaud ni genera deuda/cuotas en su cuenta corriente." : "Pendientes de contacto. Administración coordina individualmente por WhatsApp; la solicitud no confirma el lugar ni genera cobros."}</p>
    {depositRequired && !canVerify && <p className="text-primary text-sm">Verificación externa deshabilitada: faltan alias y habilitación final. El evento sigue cerrado.</p>}
    {costs && <div className="border-y border-border py-4 space-y-2"><h3 className="font-semibold">Costos conocidos · solo administración</h3>{costs.known_costs.map(c => <p key={c.label} className="text-sm">{c.label}: {formatPrice(c.amount,c.currency)} · {c.basis}</p>)}<p className="text-sm text-muted-foreground">{costs.notes}</p></div>}
    <Input aria-label="Buscar solicitudes" placeholder="Nombre, email o WhatsApp" value={search} onChange={e => setSearch(e.target.value)} />
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {loading ? <p>Cargando solicitudes…</p> : rows.length===0 ? <p className="text-muted-foreground">Todavía no hay solicitudes.</p> : rows.filter(r => JSON.stringify([r.attendees,r.email,r.phone,r.reference]).toLowerCase().includes(search.toLowerCase())).map(r => {
      const name = r.attendees.map(a => `${a.firstName} ${a.lastName}`).join(" · "); const url = individualContactUrl(r.phone,name,title,getPublicEventLink(eventId));
      const peloton = eventId === COLONIA_CONTACT_EVENT_ID ? readContactPeloton(r.comment ?? "") : {label:null,comment:r.comment};
      const confirmation=confirmations.find(c=>c.request_id===r.id);
      return <article key={r.id} className="border border-border rounded-lg p-4 space-y-3"><h3 className="font-semibold">{name}</h3><p className="text-sm">{r.reference} · {confirmation ? "Lugar confirmado · seña externa verificada" : r.status === "recibida" && !depositRequired ? "Pendiente de contacto" : contactStatusLabel[r.status] ?? r.status}</p><p>{r.contact_terms?.package_name ?? packageNames[r.package_id]}</p><p className="break-words">{r.email} · {r.phone}</p><p>{formatPrice(r.estimated_total,r.currency)} · total contractual informado, sin cargo contable</p>{confirmation && <div className="text-sm space-y-1"><p>Seña externa: {formatPrice(confirmation.amount,confirmation.currency)} recibidos por {confirmation.recipient}.</p><p>Saldo contractual informativo: {formatPrice(confirmation.remaining_snapshot,r.currency)} · no cuenta corriente Reybaud.</p><p>Verificada: {new Date(confirmation.verified_at).toLocaleString('es-AR')} · {confirmation.verification_note}</p>{confirmation.reference && <p>Referencia: {confirmation.reference}</p>}</div>}{peloton.label && <p>Pelotón: {peloton.label}{peloton.label === "No sé mi pelotón" && <span className="text-muted-foreground"> · Orientar por WhatsApp</span>}</p>}{peloton.comment && <p>{peloton.comment}</p>}{r.admin_notes && <p className="text-sm text-muted-foreground">Revisión: {r.admin_notes}</p>}<div className="flex flex-wrap gap-3">{url && <Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-4 h-4 mr-2" />Contactar por WhatsApp</a></Button>}<Button variant="outline" onClick={() => void openReview(r)}>Revisar solicitud</Button>{depositRequired && !confirmation && <Button variant="outline" disabled={!canVerify || r.status==='rechazada'} onClick={()=>{setVerifying(r);setSelected(null);setAmount(String(r.contact_terms?.deposit_amount ?? ''));setReference('');setNote('');setVerifiedCheck(false);}}>Verificar seña externa</Button>}</div></article>;
    })}
    {selected && <div className="border-t border-border pt-5 space-y-3"><h3 className="font-semibold">Revisión · {selected.reference}</h3><Select value={status} onValueChange={setStatus} disabled={confirmations.some(c=>c.request_id===selected.id)}><SelectTrigger aria-label="Estado de solicitud"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(contactStatusLabel).map(([v,l]) => <SelectItem key={v} value={v}>{v === "recibida" && !depositRequired ? "Pendiente de contacto" : l}</SelectItem>)}</SelectContent></Select><Textarea aria-label="Motivo de revisión" maxLength={1000} placeholder="Motivo de revisión" value={note} onChange={e => setNote(e.target.value)} /><div className="flex gap-3"><Button disabled={busy || note.trim().length<3} onClick={() => void save()}>Guardar revisión</Button><Button variant="ghost" onClick={() => setSelected(null)}>Cancelar</Button></div><h4 className="font-semibold">Historial</h4>{history.map((h,i)=><p key={i} className="text-sm">{new Date(h.created_at).toLocaleString('es-AR')} · {h.action} · {h.review_note}</p>)}</div>}
    {verifying && <div className="border-t border-border pt-5 space-y-3"><h3 className="font-semibold">Verificación manual externa · {verifying.reference}</h3><p>Titular: {verifying.contact_terms?.recipient}. No se registra ingreso Reybaud, pago de reserva ni factura.</p><Label htmlFor="external-amount">Importe recibido ({verifying.contact_terms?.deposit_currency})</Label><Input id="external-amount" type="number" value={amount} onChange={e=>setAmount(e.target.value)} /><Label htmlFor="external-reference">Referencia del comprobante (opcional)</Label><Input id="external-reference" maxLength={200} value={reference} onChange={e=>setReference(e.target.value)} /><Textarea aria-label="Motivo de verificación externa" placeholder="Cómo verificaste la recepción por el titular" maxLength={1000} value={note} onChange={e=>setNote(e.target.value)} /><div className="flex items-start gap-3"><Checkbox id="external-check" checked={verifiedCheck} onCheckedChange={v=>setVerifiedCheck(v===true)} /><Label htmlFor="external-check">Comprobé manualmente que el titular recibió la seña indicada.</Label></div><Button disabled={busy || !canVerify || !verifiedCheck || note.trim().length<3 || Number(amount)!==verifying.contact_terms?.deposit_amount} onClick={()=>void verify()}>Confirmar lugar · constancia externa</Button><Button variant="ghost" onClick={()=>setVerifying(null)}>Cancelar</Button></div>}
  </section>;
}