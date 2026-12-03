import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle, DialogHeader, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatPrice } from "@/lib/currency";
import { canConfirmPortalRelease, type PortalAccessReview, type PortalReviewContext } from "@/lib/studentPortalAccess";

export default function StudentPortalAccessReviews() {
  const [rows, setRows] = useState<PortalAccessReview[]>([]);
  const [filter, setFilter] = useState("blocked");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<PortalAccessReview | null>(null);
  const [context, setContext] = useState<PortalReviewContext | null>(null);
  const [note, setNote] = useState("");
  const [subscriptionReviewed, setSubscriptionReviewed] = useState(false);
  const [ledgerReviewed, setLedgerReviewed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const load = async () => {
    setLoading(true); setError("");
    const { data, error: failure } = await supabase.rpc("admin_list_portal_access_reviews");
    if (failure) { setError("No pudimos cargar la revisión de acceso. Verificá tus permisos e intentá nuevamente."); setRows([]); }
    else setRows(data as unknown as PortalAccessReview[]);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    let active = true;
    setContext(null); setNote(""); setSubscriptionReviewed(false); setLedgerReviewed(false); setConfirm(false);
    if (selected) {
      void supabase.rpc("admin_get_portal_access_review", { p_alumno_id: selected.alumno_id }).then(({ data, error: failure }) => {
        if (!active) return;
        if (failure) toast.error("No pudimos cargar la suscripción y la cuenta corriente; no se puede liberar este caso.");
        else setContext(data as unknown as PortalReviewContext);
      });
    }
    return () => { active = false; };
  }, [selected]);
  const release = async () => {
    if (!selected || !context || saving || !canConfirmPortalRelease(note, subscriptionReviewed, ledgerReviewed)) return;
    setSaving(true);
    const { error: failure } = await supabase.rpc("admin_release_portal_access", {
      p_alumno_id: selected.alumno_id, p_revision: context.revision, p_snapshot_hash: context.snapshot_hash,
      p_note: note.trim(), p_subscription_reviewed: subscriptionReviewed, p_ledger_reviewed: ledgerReviewed, p_confirm: true,
    });
    setSaving(false); setConfirm(false);
    if (failure) { toast.error(failure.message); setSelected({ ...selected }); return; }
    toast.success("Acceso liberado únicamente para el caso confirmado."); setSelected(null); void load();
  };
  const visible = rows.filter(r => (filter === "all" || r.blocked === (filter === "blocked")) && `${r.nombre} ${r.apellido ?? ""} ${r.email}`.toLowerCase().includes(search.toLowerCase().trim()));
  return <section className="space-y-4">
    <h3 className="font-heading text-xl">Revisión de acceso</h3>
    <p className="text-sm text-muted-foreground">Natalia Fernández · {rows.filter(r => r.blocked).length} pendientes de revisión individual</p>
    <div className="flex flex-wrap gap-3">
      <Input aria-label="Buscar caso de acceso" placeholder="Nombre o email" value={search} onChange={e => setSearch(e.target.value)} className="flex-1 min-w-48" />
      <Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-44" aria-label="Estado de revisión"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="blocked">Pendientes</SelectItem><SelectItem value="released">Liberados</SelectItem><SelectItem value="all">Todos</SelectItem></SelectContent></Select>
      <Button variant="outline" size="icon" aria-label="Actualizar revisión de acceso" onClick={() => void load()} disabled={loading}><RefreshCw className="h-4 w-4" /></Button>
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {loading ? <p role="status">Cargando revisión…</p> : <ul className="divide-y divide-border">
      {visible.map(row => <li key={row.alumno_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="min-w-0 flex-1"><p className="font-medium break-words">{row.nombre} {row.apellido}</p><p className="text-sm text-muted-foreground break-all">{row.email}</p><p className="text-sm">{row.blocked ? "Acceso suspendido · Revisión pendiente" : "Acceso liberado"}</p></div>
        <Button variant="outline" onClick={() => setSelected(row)}>{row.blocked ? "Revisar caso" : "Ver revisión"}</Button>
      </li>)}
      {!visible.length && <li className="py-4 text-muted-foreground">Sin casos para este filtro.</li>}
    </ul>}
    <Dialog open={!!selected} onOpenChange={open => { if (!open && !saving) setSelected(null); }}>
      <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Revisión individual · {selected?.nombre} {selected?.apellido}</DialogTitle><DialogDescription>La liberación no cambia el estado del alumno ni sus obligaciones. No se libera automáticamente por un pago.</DialogDescription></DialogHeader>
        {!context ? <p role="status">Cargando suscripción y cuenta corriente…</p> : <>
          <section className="space-y-2"><h4 className="font-semibold">Suscripciones</h4>
            {context.snapshot.subscriptions.map(s => <div key={s.id} className="border-b border-border py-2 text-sm"><p>{s.plan ?? "Plan"} · {s.estado}</p><p className="text-muted-foreground">{s.fecha_inicio ?? "—"} — {s.fecha_fin ?? "—"}{s.pago_confirmado_at ? ` · Confirmación de pago: ${s.pago_confirmado_at.substring(0, 10)}` : ""}</p></div>)}
            {!context.snapshot.subscriptions.length && <p>Sin suscripciones.</p>}
          </section>
          <section className="space-y-2"><h4 className="font-semibold">Cuenta corriente</h4>
            {context.snapshot.ledger.map((m, i) => <div key={i} className="border-b border-border py-2 text-sm"><p>{m.concepto}</p><p className="text-muted-foreground">{m.fecha?.substring(0, 10)} · Cargo {formatPrice(Number(m.debe), m.moneda)} · Pago {formatPrice(Number(m.haber), m.moneda)}</p></div>)}
            {!context.snapshot.ledger.length && <p>Sin movimientos.</p>}
          </section>
          <section className="space-y-2"><h4 className="font-semibold">Historial de revisión</h4>{context.audit.map(a => <p key={a.id} className="text-sm break-words">{a.occurred_at.substring(0, 10)} · {a.authority} · {a.note}{a.actor ? ` · Responsable: ${a.actor}` : ""}</p>)}</section>
          {context.blocked && <div className="space-y-4 border-t border-border pt-4">
            <div className="flex items-center gap-3"><Checkbox id="access-subscription-reviewed" checked={subscriptionReviewed} onCheckedChange={v => setSubscriptionReviewed(v === true)} /><Label htmlFor="access-subscription-reviewed">Revisé la suscripción de este alumno.</Label></div>
            <div className="flex items-center gap-3"><Checkbox id="access-ledger-reviewed" checked={ledgerReviewed} onCheckedChange={v => setLedgerReviewed(v === true)} /><Label htmlFor="access-ledger-reviewed">Revisé y confirmé la regularización de su cuenta corriente.</Label></div>
            <Label htmlFor="access-release-note">Motivo de liberación (obligatorio)</Label><Textarea id="access-release-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Constancia de la revisión y regularización individual" />
            <Button variant="gold" disabled={saving || !canConfirmPortalRelease(note, subscriptionReviewed, ledgerReviewed)} onClick={() => setConfirm(true)}>Confirmar liberación individual</Button>
          </div>}
        </>}
      </DialogContent>
    </Dialog>
    <AlertDialog open={confirm} onOpenChange={open => { if (!saving) setConfirm(open); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>¿Liberar únicamente a {selected?.nombre} {selected?.apellido}?</AlertDialogTitle><AlertDialogDescription>Confirmás que revisaste la suscripción y la cuenta corriente y regularizaste este caso. El motivo y tu usuario quedarán registrados. Ningún otro alumno será liberado.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel><Button variant="gold" disabled={saving} onClick={() => void release()}>{saving ? "Registrando…" : "Sí, liberar este caso"}</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}