import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, RefreshCw, Loader2, Download, Mail, CheckCircle2, RotateCcw, AlertTriangle, Split } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/currency";
import { AMOUNT_FILTER_OPTIONS, amountRange, type AmountFilter } from "@/lib/billingAmountFilter";
import { emittedPeriodFilter, invoiceNumberPattern, parseInvoiceNumberSearch, type BillingPeriod } from "@/lib/billingPeriod";
import { CreditNoteModal, type CreditNoteInvoice } from "./CreditNoteModal";
import { RefacturacionModal, type RefacturacionPlan, type RefacturacionReemplazo } from "./RefacturacionModal";
import { centavosDe, pasoRefacturacion } from "@/lib/refacturacion";

const PAGE_SIZE = 50;
const COLS =
  "id, cliente_nombre, concepto, monto, moneda, numero_comprobante, cae, fecha_emision, created_at, emisor_id, segmento, tipo_comprobante";

interface Row extends CreditNoteInvoice {
  concepto: string;
  cae: string | null;
  fecha_emision: string | null;
  created_at: string;
  segmento: string | null;
}

interface CreditRow {
  id: string;
  factura_origen_id: string;
  monto: number;
  estado: string;
  numero_comprobante: string | null;
  cae: string | null;
  fecha_emision: string | null;
  tipo_comprobante: number;
  letra_comprobante: string;
  error_detalle: string | null;
  created_at: string;
}

const SEGMENTO_LABEL: Record<string, string> = { escuela: "Escuela", viajes: "Viajes", tienda: "Tienda" };

export function TrayHistorial({ emisores, period }: { emisores: { id: string; nombre_fiscal: string }[]; period?: BillingPeriod }) {
  const periodKey = period?.key;
  const [rows, setRows] = useState<Row[]>([]);
  const [creditNotes, setCreditNotes] = useState<Record<string, CreditRow[]>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [origen, setOrigen] = useState<"todos" | "escuela" | "viajes" | "tienda">("todos");
  const [monto, setMonto] = useState<AmountFilter>("todos");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creditInvoice, setCreditInvoice] = useState<Row | null>(null);
  const [refactInvoice, setRefactInvoice] = useState<Row | null>(null);
  // Refacturaciones por factura original y por factura de reemplazo, más el estado de la otra punta.
  const [refact, setRefact] = useState<{
    byOrigen: Record<string, RefacturacionPlan>;
    byReemplazo: Record<string, RefacturacionPlan>;
    facturas: Record<string, RefacturacionReemplazo>;
  }>({ byOrigen: {}, byReemplazo: {}, facturas: {} });

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = useCallback(
    async (from: number) => {
      let q = supabase
        .from("facturas")
        .select(COLS)
        .eq("estado", "emitida")
        .not("cae", "is", null)
        .order("created_at", { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (origen !== "todos") q = q.eq("segmento", origen);
      if (period) q = q.or(emittedPeriodFilter(period));
      const numberSearch = parseInvoiceNumberSearch(debounced);
      if (numberSearch) q = q.like("numero_comprobante", invoiceNumberPattern(numberSearch));
      else if (debounced) q = q.ilike("cliente_nombre", `%${debounced}%`);
      const range = amountRange(monto);
      if (range.gte !== undefined) q = q.gte("monto", range.gte);
      if (range.lt !== undefined) q = q.lt("monto", range.lt);
      const { data, error } = await q;
      if (error) throw error;
      return ((data as any[]) || []).map((r) => ({ ...r, monto: Number(r.monto || 0) })) as Row[];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [origen, debounced, monto, periodKey],
  );

  const fetchCreditNotes = useCallback(async (invoiceIds: string[]) => {
    if (invoiceIds.length === 0) return {} as Record<string, CreditRow[]>;
    const { data, error } = await supabase
      .from("notas_credito" as any)
      .select("id, factura_origen_id, monto, estado, numero_comprobante, cae, fecha_emision, tipo_comprobante, letra_comprobante, error_detalle, created_at")
      .in("factura_origen_id", invoiceIds)
      .order("created_at", { ascending: false });
    if (error) throw error;

    const grouped: Record<string, CreditRow[]> = {};
    ((data as any[]) || []).forEach((item) => {
      const row = { ...item, monto: Number(item.monto || 0) } as CreditRow;
      grouped[row.factura_origen_id] = [...(grouped[row.factura_origen_id] || []), row];
    });
    return grouped;
  }, []);

  const fetchRefact = useCallback(async (invoiceIds: string[]) => {
    const empty = { byOrigen: {}, byReemplazo: {}, facturas: {} } as typeof refact;
    if (invoiceIds.length === 0) return empty;
    const list = invoiceIds.join(",");
    const { data, error } = await supabase
      .from("factura_refacturaciones" as any)
      .select("id, factura_origen_id, nota_credito_id, factura_reemplazo_id, items, total_centavos, nc_idempotency_key")
      .or(`factura_origen_id.in.(${list}),factura_reemplazo_id.in.(${list})`);
    if (error) throw error;
    const plans = ((data as any[]) || []) as RefacturacionPlan[];
    plans.forEach((p) => {
      empty.byOrigen[p.factura_origen_id] = p;
      if (p.factura_reemplazo_id) empty.byReemplazo[p.factura_reemplazo_id] = p;
    });
    const otherIds = Array.from(new Set(plans.flatMap((p) => [p.factura_origen_id, p.factura_reemplazo_id]).filter(Boolean))) as string[];
    if (otherIds.length > 0) {
      const { data: fs, error: fErr } = await supabase
        .from("facturas").select("id, estado, cae, numero_comprobante, error_detalle").in("id", otherIds);
      if (fErr) throw fErr;
      ((fs as any[]) || []).forEach((f) => { empty.facturas[f.id] = f; });
    }
    return empty;
  }, []);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const page = await fetchPage(0);
      const ids = page.map((r) => r.id);
      const [notes, plans] = await Promise.all([fetchCreditNotes(ids), fetchRefact(ids)]);
      setRows(page);
      setCreditNotes(notes);
      setRefact(plans);
      setHasMore(page.length === PAGE_SIZE);
    } catch (e: any) {
      toast({ title: "Error al cargar historial", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [fetchPage, fetchCreditNotes, fetchRefact]);

  useEffect(() => { load(); }, [load]);

  // Tras un paso de refacturación: releer solo esa factura, sin perder la lista ni la paginación.
  const refreshInvoice = useCallback(async (id: string) => {
    try {
      const [notes, plans] = await Promise.all([fetchCreditNotes([id]), fetchRefact([id])]);
      setCreditNotes((prev) => ({ ...prev, [id]: notes[id] || [] }));
      setRefact((prev) => {
        const byOrigen = { ...prev.byOrigen, ...plans.byOrigen };
        return { byOrigen, byReemplazo: { ...prev.byReemplazo, ...plans.byReemplazo }, facturas: { ...prev.facturas, ...plans.facturas } };
      });
    } catch (e: any) {
      toast({ title: "No se pudo actualizar la factura", description: e.message, variant: "destructive" });
    }
  }, [fetchCreditNotes, fetchRefact]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const page = await fetchPage(rows.length);
      const ids = page.map((r) => r.id);
      const [notes, plans] = await Promise.all([fetchCreditNotes(ids), fetchRefact(ids)]);
      setRows((prev) => [...prev, ...page]);
      setCreditNotes((prev) => ({ ...prev, ...notes }));
      setRefact((prev) => ({
        byOrigen: { ...prev.byOrigen, ...plans.byOrigen },
        byReemplazo: { ...prev.byReemplazo, ...plans.byReemplazo },
        facturas: { ...prev.facturas, ...plans.facturas },
      }));
      setHasMore(page.length === PAGE_SIZE);
    } catch (e: any) {
      toast({ title: "Error al cargar más facturas", description: e.message, variant: "destructive" });
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDownload = async (id: string) => {
    setBusyId(id + ":pdf");
    try {
      const { data, error } = await supabase.functions.invoke("generate-factura-pdf", { body: { factura_id: id } });
      if (error) throw error;
      const url = (data as any)?.signed_url;
      if (!url) throw new Error("Sin URL");
      window.open(url, "_blank");
    } catch (e: any) {
      toast({ title: "Error al generar PDF", description: e.message, variant: "destructive" });
    } finally { setBusyId(null); }
  };

  const handleResend = async (id: string) => {
    setBusyId(id + ":mail");
    try {
      const { data, error } = await supabase.functions.invoke("send-factura-email", { body: { factura_id: id } });
      if (error || (data as any)?.error) throw new Error(error?.message || (data as any).error);
      toast({ title: "Email enviado al cliente" });
    } catch (e: any) {
      toast({ title: "Error al enviar email", description: e.message, variant: "destructive" });
    } finally { setBusyId(null); }
  };

  const emisorName = (id: string | null) => emisores.find((e) => e.id === id)?.nombre_fiscal;
  const activeCreditAmount = (invoiceId: string) => (creditNotes[invoiceId] || [])
    .filter((n) => ["procesando", "enviando", "emitida"].includes(n.estado))
    .reduce((sum, n) => sum + Number(n.monto || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Buscar cliente o N° de factura" aria-label="Buscar cliente o número de factura" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={origen} onValueChange={(v: any) => setOrigen(v)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            <SelectItem value="escuela">Escuela</SelectItem>
            <SelectItem value="viajes">Viajes</SelectItem>
            <SelectItem value="tienda">Tienda</SelectItem>
          </SelectContent>
        </Select>
        <Select value={monto} onValueChange={(v) => setMonto(v as AmountFilter)}>
          <SelectTrigger className="w-full sm:w-64" aria-label="Filtrar por monto"><SelectValue /></SelectTrigger>
          <SelectContent>
            {AMOUNT_FILTER_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="sm" onClick={() => load()} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-1 ${loading ? "animate-spin" : ""}`} /> Actualizar
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground text-center py-8">Cargando historial...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">{period
            ? `No hay facturas emitidas en ${period.label}${debounced || origen !== "todos" || monto !== "todos" ? " con estos filtros" : ""}. Probá con otro período.`
            : debounced || origen !== "todos" || monto !== "todos" ? "No hay facturas emitidas con estos filtros." : "Todavía no hay facturas emitidas."}</p>
      ) : (
        <div className="space-y-2">
          {rows.map((f) => {
            const fecha = new Date(f.fecha_emision || f.created_at).toLocaleDateString("es-AR", {
              day: "numeric", month: "short", year: "numeric", timeZone: "America/Argentina/Buenos_Aires",
            });
            const notes = creditNotes[f.id] || [];
            const acreditado = activeCreditAmount(f.id);
            const disponible = Math.max(0, Math.round((Number(f.monto) - acreditado) * 100) / 100);
            const canCredit = [1, 6, 11].includes(Number(f.tipo_comprobante)) && Boolean(f.emisor_id) && disponible > 0;
            const plan = refact.byOrigen[f.id];
            const reemplazo = plan?.factura_reemplazo_id ? refact.facturas[plan.factura_reemplazo_id] : null;
            const paso = pasoRefacturacion({ totalCentavos: centavosDe(f.monto), planGuardado: Boolean(plan), notas: notes, reemplazo });
            const canRefact = [1, 6, 11].includes(Number(f.tipo_comprobante)) && Boolean(f.emisor_id)
              && (f.moneda || "ARS") === "ARS" && Boolean(f.numero_comprobante) && paso !== "bloqueada_parcial";
            const reemplazaA = refact.byReemplazo[f.id] ? refact.facturas[refact.byReemplazo[f.id].factura_origen_id] : null;

            return (
              <div key={f.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-foreground">{f.cliente_nombre}</p>
                      <Badge className="text-[10px] gap-1"><CheckCircle2 className="w-3 h-3" /> Facturada</Badge>
                      {f.numero_comprobante && (
                        <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                          N° {f.numero_comprobante}
                        </span>
                      )}
                      {f.segmento && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground">
                          {SEGMENTO_LABEL[f.segmento] || f.segmento}
                        </span>
                      )}
                      {refact.byReemplazo[f.id] && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground">
                          Reemplaza a {reemplazaA?.numero_comprobante ? `N° ${reemplazaA.numero_comprobante}` : "una factura anterior"}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{f.concepto}</p>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <span>{fecha}</span>
                      {emisorName(f.emisor_id) && <span>{emisorName(f.emisor_id)}</span>}
                      {f.cae && <span className="opacity-60">CAE {f.cae}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                    <div className="text-right mr-1">
                      <p className="text-sm font-bold tabular-nums">{formatPrice(f.monto, (f.moneda || "ARS") as any)}</p>
                      {acreditado > 0 && (
                        <p className="text-[10px] text-muted-foreground">Acreditado {formatPrice(acreditado, (f.moneda || "ARS") as any)} · disp. {formatPrice(disponible, (f.moneda || "ARS") as any)}</p>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setCreditInvoice(f)}
                      disabled={!canCredit}
                      title={disponible <= 0 ? "La factura ya fue acreditada por completo" : "Emitir nota de crédito"}
                    >
                      <RotateCcw className="w-4 h-4 mr-1" /> Nota de crédito
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRefactInvoice(f)}
                      disabled={!canRefact}
                      title={paso === "bloqueada_parcial" ? "Tiene una nota de crédito parcial: requiere nota de crédito total" : "Reemplazar por una factura con dos ítems"}
                    >
                      <Split className="w-4 h-4 mr-1" /> {plan ? "Refacturación" : "Refacturar"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDownload(f.id)} disabled={busyId === f.id + ":pdf"}>
                      {busyId === f.id + ":pdf" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleResend(f.id)} disabled={busyId === f.id + ":mail"}>
                      {busyId === f.id + ":mail" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>

                {plan && (
                  <div className="border-t border-border/60 pt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-medium">Refacturación en dos ítems</span>
                    <Badge variant="outline" className="text-[10px]">
                      {paso === "completa" ? "Reemplazo emitido"
                        : paso === "emitir_reemplazo" ? (reemplazo ? "Reemplazo pendiente de emisión" : "Nota de crédito autorizada · falta el reemplazo")
                        : paso === "reemplazo_en_proceso" ? "Reemplazo en proceso"
                        : paso === "nc_en_proceso" ? "Nota de crédito en proceso"
                        : paso === "bloqueada_parcial" ? "Bloqueada por nota de crédito parcial"
                        : "Preparada · sin emitir"}
                    </Badge>
                    {reemplazo?.numero_comprobante && <span className="text-muted-foreground">Nueva factura N° {reemplazo.numero_comprobante}</span>}
                  </div>
                )}

                {notes.length > 0 && (
                  <div className="border-t border-border/60 pt-2 space-y-1.5">
                    {notes.map((n) => (
                      <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/20 px-2.5 py-2 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium">Nota de Crédito {n.letra_comprobante}</span>
                          {n.numero_comprobante && <span className="text-muted-foreground">N° {n.numero_comprobante}</span>}
                          {n.estado === "emitida" ? (
                            <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/30">Emitida</Badge>
                          ) : n.estado === "error" ? (
                            <Badge variant="outline" className="text-[10px] text-destructive border-destructive/30"><AlertTriangle className="w-3 h-3 mr-1" /> Error</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">Procesando</Badge>
                          )}
                          {n.error_detalle && <span className="text-destructive text-[10px]">{n.error_detalle}</span>}
                        </div>
                        <span className="font-semibold text-destructive">− {formatPrice(n.monto, (f.moneda || "ARS") as any)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {hasMore && (
            <div className="pt-2 text-center">
              <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null} Cargar más
              </Button>
            </div>
          )}
        </div>
      )}

      <CreditNoteModal
        open={Boolean(creditInvoice)}
        onOpenChange={(open) => !open && setCreditInvoice(null)}
        factura={creditInvoice}
        acreditado={creditInvoice ? activeCreditAmount(creditInvoice.id) : 0}
        onCompleted={load}
      />
      <RefacturacionModal
        open={Boolean(refactInvoice)}
        onOpenChange={(open) => !open && setRefactInvoice(null)}
        factura={refactInvoice}
        plan={refactInvoice ? refact.byOrigen[refactInvoice.id] || null : null}
        notas={refactInvoice ? creditNotes[refactInvoice.id] || [] : []}
        reemplazo={refactInvoice && refact.byOrigen[refactInvoice.id]?.factura_reemplazo_id
          ? refact.facturas[refact.byOrigen[refactInvoice.id].factura_reemplazo_id as string] || null : null}
        onChanged={() => (refactInvoice ? refreshInvoice(refactInvoice.id) : undefined)}
      />
    </div>
  );
}
