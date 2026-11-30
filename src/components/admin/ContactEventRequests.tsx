import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { contactStatusLabel, individualContactUrl } from "@/lib/contactEvent";
import { formatPrice } from "@/lib/currency";
import { MessageCircle, RefreshCw } from "lucide-react";

interface Row { id: string; reference: string; email: string; phone: string; attendees: { firstName: string; lastName: string }[]; comment: string; status: string; estimated_total: number; currency: string; admin_notes: string; created_at: string }
export default function ContactEventRequests({ eventId, title }: { eventId: string; title: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [costs, setCosts] = useState<{ known_costs: { label: string; amount: number; currency: string; basis: string }[]; notes: string } | null>(null);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(""); const [selected, setSelected] = useState<Row | null>(null);
  const [status, setStatus] = useState("en_revision"); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => {
    setLoading(true); setError("");
    const { data, error: failure } = await supabase.from("event_enrollment_requests").select("id,reference,email,phone,attendees,comment,status,estimated_total,currency,admin_notes,created_at").eq("event_id", eventId).order("created_at", { ascending: false });
    if (failure) setError(failure.message); else setRows((data ?? []) as unknown as Row[]);
    const { data: internal, error: costError } = await supabase.from("event_contact_private_costs" as never).select("known_costs,notes").eq("event_id", eventId).maybeSingle();
    setCosts(internal as unknown as typeof costs); if (costError) setError(costError.message);
    setLoading(false);
  };
  useEffect(() => { void load(); }, [eventId]);
  const save = async () => {
    if (!selected || busy) return; setBusy(true);
    const { data, error: failure } = await supabase.rpc("admin_review_contact_event_request" as never, { p_request_id: selected.id, p_status: status, p_note: note } as never);
    if (failure || !(data as { ok?: boolean } | null)?.ok) setError(failure?.message ?? "No se confirmó la revisión."); else { setSelected(null); await load(); }
    setBusy(false);
  };
  return <section className="space-y-5">
    <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">Solicitudes de jornada · {rows.length}</h2><Button variant="outline" size="icon" aria-label="Actualizar solicitudes" onClick={() => void load()}><RefreshCw className="w-4 h-4" /></Button></div>
    <p className="text-muted-foreground text-sm">Pendientes de contacto/confirmación. No generan deuda, cuotas ni cobros. El contacto individual lo inicia administración.</p>
    {costs && <div className="border-y border-border py-4 space-y-2"><h3 className="font-semibold">Costos conocidos · solo administración</h3>{costs.known_costs.map(c => <p key={c.label} className="text-sm">{c.label}: {formatPrice(c.amount,c.currency)} · {c.basis}</p>)}<p className="text-sm text-muted-foreground">{costs.notes}</p></div>}
    <Input aria-label="Buscar solicitudes" placeholder="Nombre, email o WhatsApp" value={search} onChange={e => setSearch(e.target.value)} />
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {loading ? <p>Cargando solicitudes…</p> : rows.length===0 ? <p className="text-muted-foreground">Todavía no hay solicitudes.</p> : rows.filter(r => JSON.stringify([r.attendees,r.email,r.phone,r.reference]).toLowerCase().includes(search.toLowerCase())).map(r => {
      const name = r.attendees.map(a => `${a.firstName} ${a.lastName}`).join(" · "); const url = individualContactUrl(r.phone,name,title);
      return <article key={r.id} className="border border-border rounded-lg p-4 space-y-3"><h3 className="font-semibold">{name}</h3><p className="text-sm">{r.reference} · {contactStatusLabel[r.status] ?? r.status}</p><p className="break-words">{r.email} · {r.phone}</p><p>{formatPrice(r.estimated_total,r.currency)} · importe informado, sin cargo contable</p>{r.comment && <p>{r.comment}</p>}{r.admin_notes && <p className="text-sm text-muted-foreground">Revisión: {r.admin_notes}</p>}<div className="flex flex-wrap gap-3">{url && <Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-4 h-4 mr-2" />Contactar por WhatsApp</a></Button>}<Button variant="outline" onClick={() => { setSelected(r); setStatus(r.status); setNote(""); }}>Revisar solicitud</Button></div></article>;
    })}
    {selected && <div className="border-t border-border pt-5 space-y-3"><h3 className="font-semibold">Revisión · {selected.reference}</h3><Select value={status} onValueChange={setStatus}><SelectTrigger aria-label="Estado de solicitud"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(contactStatusLabel).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select><Textarea aria-label="Motivo de revisión" maxLength={1000} placeholder="Motivo de revisión" value={note} onChange={e => setNote(e.target.value)} /><div className="flex gap-3"><Button disabled={busy || note.trim().length<3} onClick={() => void save()}>Guardar revisión</Button><Button variant="ghost" onClick={() => setSelected(null)}>Cancelar</Button></div></div>}
  </section>;
}