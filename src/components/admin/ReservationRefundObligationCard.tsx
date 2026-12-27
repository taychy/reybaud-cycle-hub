import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/currency";
import { REFUND_ESTADO_LABEL, type RefundEstado } from "@/lib/cancellationRefund";

interface Row {
  estado: RefundEstado; monto_bruto: number; monto_retenido: number; monto_sugerido: number;
  monto_devuelto: number; moneda: string; regla_aplicada: string | null; politica_texto: string | null; ajustado_manual: boolean;
}

interface CreditPreview {
  available: number; can_execute: boolean;
  done: null | { reference: string; executed_at: string | null; amount: number; payment_id: string; target_reservation_id: string; target_event: string | null; note: string };
  candidates: Array<{ payment_id: string; reservation_id: string; event: string | null; amount: number; payment_date: string; method: string; reference: string | null; target_total: number; target_paid: number; target_balance: number }>;
}
interface GroupPlan {
  receipt: { id: string; reference?: string | null; amount: number; payment_date?: string; method?: string };
  blocked?: string; source_ids?: string[]; cession_total?: number;
  sources?: Array<{ reservation_id: string; holder: string | null; event: string | null; available: number }>;
  payments?: Array<{ payment_id: string; reservation_id: string; holder: string | null; event: string | null; amount: number; target_total: number; target_paid: number; target_balance: number }>;
  distribution?: Array<{ source_reservation_id: string; payment_id: string; target_reservation_id: string; amount: number; cession: boolean }>;
}
interface GroupPreview {
  can_execute: boolean; proposals: GroupPlan[];
  done: null | { reference: string; executed_at: string | null; note: string; total: number;
    allocations: Array<{ source_reservation_id: string; source_holder: string | null; payment_id: string; target_reservation_id: string; target_holder: string | null; target_event: string | null; amount: number; cession: boolean }> };
}
const dmy = (d: string) => { const [y, m, dd] = String(d).slice(0, 10).split("-"); return `${dd}/${m}/${y}`; };

/** Ficha de reserva cancelada: devolución sugerida, devuelto, pendiente y estado. */
export default function ReservationRefundObligationCard({ reservationId, fallbackDevuelto, moneda }: {
  reservationId: string; fallbackDevuelto: number; moneda: string;
}) {
  const [row, setRow] = useState<Row | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [credit, setCredit] = useState<CreditPreview | null>(null);
  const [creditOpen, setCreditOpen] = useState(false);
  const [payId, setPayId] = useState("");
  const [nota, setNota] = useState("");
  const [group, setGroup] = useState<GroupPreview | null>(null);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [groupNota, setGroupNota] = useState("");
  const [cesionOk, setCesionOk] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from("reservation_refund_obligations" as any).select("*").eq("reservation_id", reservationId).maybeSingle();
    setRow((data as any) ?? null);
    // Crédito ya aplicado en otra reserva: vínculo existente o pagos que se pueden regularizar (solo lectura).
    const { data: cp } = await supabase.rpc("admin_applied_camp_credit_preview" as any, { p_source_reservation_id: reservationId });
    setCredit((cp as any) ?? null);
    // Mismo caso cuando un solo recibo cubrió a varios titulares (grupo).
    const { data: gp } = await supabase.rpc("admin_applied_camp_credit_group_preview" as any, { p_source_reservation_id: reservationId });
    setGroup((gp as any) ?? null);
    setLoaded(true);
  }, [reservationId]);
  useEffect(() => { load(); }, [load]);

  if (!loaded) return null;
  const m = row?.moneda || moneda;
  const f = (n: number) => formatPrice(Number(n || 0), m);

  const creditoAplicado = row?.estado === "credito_aplicado";
  const devuelto = row ? Number(row.monto_devuelto) : Number(fallbackDevuelto || 0);
  const pendiente = !row || creditoAplicado ? 0 : Math.max(0, Number(row.monto_sugerido) - Number(row.monto_devuelto));
  const usable = (group?.proposals ?? []).filter((g) => !g.blocked);
  const plan = usable.find((g) => g.receipt.id === groupId) ?? (usable.length === 1 ? usable[0] : undefined);
  const cesion = Number(plan?.cession_total || 0);
  const quien = (id: string, list?: Array<{ reservation_id: string; holder: string | null }>) => list?.find((x) => x.reservation_id === id)?.holder || `reserva ${id.slice(0, 8)}`;
  const regularizarGrupo = async () => {
    if (!plan?.source_ids) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_regularize_applied_camp_credit_group" as any, {
      p_receipt_id: plan.receipt.id, p_source_reservation_ids: plan.source_ids, p_note: groupNota, p_confirm_cession: cesion > 0 && cesionOk,
    });
    setBusy(false);
    if (error) { toast({ title: "No se regularizó", description: error.message, variant: "destructive" }); return; }
    toast({ title: (data as any)?.status === "ya_regularizado" ? "Ya estaba regularizado" : "Créditos regularizados", description: "No se crearon pagos ni devoluciones." });
    setGroupOpen(false); setGroupNota(""); setGroupId(""); setCesionOk(false);
    load();
  };
  const cand = credit?.candidates.find((c) => c.payment_id === payId) ?? (credit?.candidates.length === 1 ? credit.candidates[0] : undefined);
  const regularizar = async () => {
    if (!cand) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_regularize_applied_camp_credit" as any, { p_source_reservation_id: reservationId, p_payment_id: cand.payment_id, p_note: nota });
    setBusy(false);
    if (error) { toast({ title: "No se regularizó", description: error.message, variant: "destructive" }); return; }
    toast({ title: (data as any)?.status === "ya_regularizado" ? "Ya estaba regularizado" : "Crédito regularizado", description: "No se crearon pagos ni devoluciones." });
    setCreditOpen(false); setNota(""); setPayId("");
    load();
  };
  const guardar = async () => {
    const n = Number(monto.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(n)) { toast({ title: "Monto inválido", variant: "destructive" }); return; }
    setBusy(true);
    const { error } = await supabase.rpc("ajustar_obligacion_devolucion" as any, { p_reservation_id: reservationId, p_monto: n, p_motivo: motivo });
    setBusy(false);
    if (error) { toast({ title: "No se pudo guardar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Monto de devolución actualizado" });
    setEditing(false); setMonto(""); setMotivo("");
    load();
  };

  const creditBlock = (
    <>
      {credit?.done && (
        <div className="rounded-md border border-border bg-muted/30 p-2 text-xs space-y-1">
          <p className="font-semibold">Saldo aplicado como crédito: {f(credit.done.amount)}</p>
          <p>Destino: {credit.done.target_event || "otra reserva"} · reserva {credit.done.target_reservation_id.slice(0, 8)} · pago {credit.done.payment_id.slice(0, 8)}</p>
          <p className="text-muted-foreground">Referencia {credit.done.reference}{credit.done.executed_at ? ` · ${new Date(credit.done.executed_at).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}` : ""}. No es un ingreso nuevo ni una devolución en dinero.</p>
          <p className="text-muted-foreground whitespace-pre-wrap">{credit.done.note}</p>
        </div>
      )}
      {!creditoAplicado && !credit?.done && devuelto === 0 && (credit?.candidates.length ?? 0) > 0 && (creditOpen ? (
        <div className="rounded-md border border-border p-2 space-y-2 text-xs">
          <p className="font-semibold">Regularizar crédito ya aplicado</p>
          <p className="text-muted-foreground">Saldo disponible de esta reserva: {f(credit!.available)}. Elegí el pago de la otra reserva que en realidad fue este saldo. No se crea ningún pago ni devolución y no cambian importes ni fechas.</p>
          {credit!.candidates.map((c) => (
            <label key={c.payment_id} className="flex items-start gap-2 cursor-pointer">
              <input type="radio" name={`cred-${reservationId}`} className="mt-0.5" checked={cand?.payment_id === c.payment_id} onChange={() => setPayId(c.payment_id)} />
              <span>{c.event || "Reserva"} · {f(c.amount)} · {dmy(c.payment_date)} · {c.method}{c.reference ? ` «${c.reference}»` : ""}<br />
                <span className="text-muted-foreground">Esa reserva queda igual: total {f(c.target_total)}, pagado {f(c.target_paid)}, saldo {f(c.target_balance)}</span></span>
            </label>
          ))}
          <Input placeholder="Quién lo autorizó y por qué" value={nota} onChange={(e) => setNota(e.target.value)} />
          {!credit!.can_execute && <p className="text-muted-foreground">Solo super administración puede confirmar.</p>}
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !cand || nota.trim().length < 10 || !credit!.can_execute} onClick={regularizar}>Confirmar crédito aplicado</Button>
            <Button size="sm" variant="ghost" onClick={() => setCreditOpen(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setCreditOpen(true)}>Regularizar crédito ya aplicado</Button>
      ))}
      {group?.done && (
        <div className="rounded-md border border-border bg-muted/30 p-2 text-xs space-y-1">
          <p className="font-semibold">Saldo aplicado como crédito (recibo compartido de {f(group.done.total)})</p>
          {group.done.allocations.map((a) => (
            <p key={a.source_reservation_id + a.payment_id} className={a.source_reservation_id === reservationId ? "" : "text-muted-foreground"}>
              {a.source_holder || `Reserva ${a.source_reservation_id.slice(0, 8)}`} → {a.target_holder || "otra reserva"} · {a.target_event || "reserva"} {a.target_reservation_id.slice(0, 8)} · pago {a.payment_id.slice(0, 8)}: {f(a.amount)}{a.cession ? " (cesión autorizada)" : ""}
            </p>
          ))}
          <p className="text-muted-foreground">Referencia {group.done.reference.slice(0, 13)}{group.done.executed_at ? ` · ${new Date(group.done.executed_at).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}` : ""}. No es un ingreso nuevo ni una devolución en dinero.</p>
          <p className="text-muted-foreground whitespace-pre-wrap">{group.done.note}</p>
        </div>
      )}
      {!creditoAplicado && !credit?.done && !group?.done && devuelto === 0 && (group?.proposals.length ?? 0) > 0 && (groupOpen ? (
        <div className="rounded-md border border-border p-2 space-y-2 text-xs">
          <p className="font-semibold">Regularizar crédito de grupo ya aplicado</p>
          <p className="text-muted-foreground">Un mismo recibo cubrió a varios titulares con el saldo de sus reservas canceladas. No se crea ningún pago ni devolución y no cambian el recibo, los importes ni las fechas.</p>
          {group!.proposals.map((g) => g.blocked ? (
            <p key={g.receipt.id} className="text-muted-foreground">Recibo{g.receipt.reference ? ` «${g.receipt.reference}»` : ""} de {f(g.receipt.amount)}: no se puede regularizar. {g.blocked}</p>
          ) : (
            <label key={g.receipt.id} className="flex items-start gap-2 cursor-pointer">
              <input type="radio" name={`grp-${reservationId}`} className="mt-0.5" checked={plan?.receipt.id === g.receipt.id} onChange={() => { setGroupId(g.receipt.id); setCesionOk(false); }} />
              <span className="space-y-1">
                <span className="block">Recibo{g.receipt.reference ? ` «${g.receipt.reference}»` : ""} · {f(g.receipt.amount)}{g.receipt.payment_date ? ` · ${dmy(g.receipt.payment_date)}` : ""} · {g.receipt.method}</span>
                <span className="block text-muted-foreground">Saldos de origen: {g.sources!.map((x) => `${x.holder || x.reservation_id.slice(0, 8)} ${f(x.available)}`).join(" + ")}</span>
                {g.distribution!.map((d) => (
                  <span key={d.source_reservation_id + d.payment_id} className="block">
                    {quien(d.source_reservation_id, g.sources)} → {quien(d.target_reservation_id, g.payments)}: {f(d.amount)}{d.cession ? " (cesión entre titulares)" : ""}
                  </span>
                ))}
                {g.payments!.map((x) => (
                  <span key={x.payment_id} className="block text-muted-foreground">Reserva de {x.holder || x.reservation_id.slice(0, 8)} queda igual: total {f(x.target_total)}, pagado {f(x.target_paid)}, saldo {f(x.target_balance)}</span>
                ))}
              </span>
            </label>
          ))}
          {plan && cesion > 0 && (
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={cesionOk} onChange={(e) => setCesionOk(e.target.checked)} />
              <span>Autorizo expresamente la cesión de {f(cesion)} entre titulares.</span>
            </label>
          )}
          <Input placeholder="Quién lo autorizó y por qué" value={groupNota} onChange={(e) => setGroupNota(e.target.value)} />
          {!group!.can_execute && <p className="text-muted-foreground">Solo super administración puede confirmar.</p>}
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !plan || groupNota.trim().length < 10 || !group!.can_execute || (cesion > 0 && !cesionOk)} onClick={regularizarGrupo}>Confirmar créditos aplicados</Button>
            <Button size="sm" variant="ghost" onClick={() => setGroupOpen(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setGroupOpen(true)}>Regularizar crédito de grupo ya aplicado</Button>
      ))}
    </>
  );

  if (!row) {
    // Cancelación histórica sin obligación registrada: solo se derivan las devoluciones reales.
    return (
      <div className="rounded-xl border border-border/50 p-3 text-xs space-y-2">
        <p className="font-semibold text-muted-foreground uppercase tracking-wider">Devolución</p>
        <p>Devuelto: <span className="font-semibold">{f(fallbackDevuelto)}</span></p>
        <p className="text-muted-foreground">Cancelación anterior al cálculo de devolución sugerida.</p>
        {creditBlock}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Devolución por cancelación</h4>
        <Badge variant={row.estado === "completada" || row.estado === "no_corresponde" || creditoAplicado ? "outline" : "default"}>{REFUND_ESTADO_LABEL[row.estado]}</Badge>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div><p className="text-sm font-semibold">{row.estado === "revision_manual" ? "A definir" : creditoAplicado ? "—" : f(row.monto_sugerido)}</p><p className="text-[10px] text-muted-foreground">Devolución sugerida</p></div>
        <div><p className="text-sm font-semibold">{f(row.monto_devuelto)}</p><p className="text-[10px] text-muted-foreground">Devuelto</p></div>
        <div><p className={`text-sm font-semibold ${pendiente > 0 ? "text-primary" : ""}`}>{f(pendiente)}</p><p className="text-[10px] text-muted-foreground">Pendiente de devolver</p></div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Pagado {f(row.monto_bruto)} · No reembolsable {f(row.monto_retenido)}{row.ajustado_manual ? " · ajustado a mano" : ""}
      </p>
      {row.regla_aplicada && <p className="text-xs">{row.regla_aplicada}</p>}
      {row.estado === "revision_manual" && row.politica_texto && (
        <div className="rounded-md border border-border bg-muted/30 p-2 text-xs whitespace-pre-wrap max-h-40 overflow-y-auto">{row.politica_texto}</div>
      )}
      {creditBlock}
      {row.estado !== "completada" && !creditoAplicado && (editing ? (
        <div className="space-y-2">
          <Input inputMode="decimal" placeholder="Monto a devolver" value={monto} onChange={(e) => setMonto(e.target.value)} />
          <Input placeholder="Motivo del ajuste" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !monto || !motivo.trim()} onClick={guardar}>Guardar</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          {row.estado === "revision_manual" ? "Cargar monto a devolver" : "Ajustar monto sugerido"}
        </Button>
      ))}
    </div>
  );
}
