import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogHeader, DialogDescription } from "@/components/ui/dialog";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatPrice } from "@/lib/currency";
import { type PortalAccessReview, type PortalReviewContext } from "@/lib/studentPortalAccess";

export default function StudentPortalAccessReviews() {
  const [rows, setRows] = useState<PortalAccessReview[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<PortalAccessReview | null>(null);
  const [context, setContext] = useState<PortalReviewContext | null>(null);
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
    setContext(null);
    if (selected) {
      void supabase.rpc("admin_get_portal_access_review", { p_alumno_id: selected.alumno_id }).then(({ data, error: failure }) => {
        if (!active) return;
        if (failure) toast.error("No pudimos cargar el historial. Intentá nuevamente.");
        else setContext(data as unknown as PortalReviewContext);
      });
    }
    return () => { active = false; };
  }, [selected]);
  const visible = rows.filter(r => `${r.nombre} ${r.apellido ?? ""} ${r.email}`.toLowerCase().includes(search.toLowerCase().trim()));
  return <section className="space-y-4">
    <h3 className="font-heading text-xl">Historial de revisión de acceso</h3>
    <p className="text-sm text-muted-foreground">Bloqueo extraordinario retirado por Dirección. {rows.length} registros históricos; solo lectura.</p>
    <div className="flex flex-wrap gap-3">
      <Input aria-label="Buscar caso de acceso" placeholder="Nombre o email" value={search} onChange={e => setSearch(e.target.value)} className="flex-1 min-w-48" />
      <Button variant="outline" size="icon" aria-label="Actualizar revisión de acceso" onClick={() => void load()} disabled={loading}><RefreshCw className="h-4 w-4" /></Button>
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {loading ? <p role="status">Cargando revisión…</p> : <ul className="divide-y divide-border">
      {visible.map(row => <li key={row.alumno_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="min-w-0 flex-1"><p className="font-medium break-words">{row.nombre} {row.apellido}</p><p className="text-sm text-muted-foreground break-all">{row.email}</p><p className="text-sm">{row.release_note ?? "Registro histórico"}</p></div>
        <Button variant="outline" onClick={() => setSelected(row)}>Ver historial</Button>
      </li>)}
      {!visible.length && <li className="py-4 text-muted-foreground">Sin registros para esta búsqueda.</li>}
    </ul>}
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}>
      <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Revisión individual · {selected?.nombre} {selected?.apellido}</DialogTitle><DialogDescription>Historial de solo lectura. La situación financiera y los permisos ordinarios se gestionan desde sus módulos habituales.</DialogDescription></DialogHeader>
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

        </>}
      </DialogContent>
    </Dialog>
  </section>;
}