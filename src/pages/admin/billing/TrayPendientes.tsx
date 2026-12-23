import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, RefreshCw, FileText, Loader2, Database } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/currency";
import { BillingInvoiceLauncher, InvoiceSource } from "@/components/admin/BillingInvoiceLauncher";
import { BulkInvoiceModal, BulkFacturaRow } from "./BulkInvoiceModal";
import { resolverEmisorCobro } from "@/lib/invoiceEmisorResolver";
import { isFacturaEmitida, edgeFunctionErrorMessage } from "@/lib/billingInvoiceLink";
import { AlertTriangle } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { FacturacionAutoConfigCard } from "@/components/admin/FacturacionAutoConfigCard";
import { RuteoUnidadCard } from "@/components/admin/RuteoUnidadCard";
import { ColaEmisorOverrideDialog } from "@/components/admin/ColaEmisorOverrideDialog";
import { autoEstadoUi, emisorOrigenLabel, periodoLabel } from "@/lib/facturacionAuto";
import { canChangeBillingExclusion, canInvoiceQueueRow, isBillingExcluded } from "@/lib/billingQueueExclusion";
import { QueueExclusionAction } from "./QueueExclusionAction";
import { billingStudentLink, readBillingNavigation, updateBillingNavigation } from "@/lib/billingTrayNavigation";

interface PreflightRow {
  cola_id: string;
  clase: "ok" | "documento_faltante" | "documento_invalido" | "tipo_inconsistente" | "cliente_sin_identidad";
  mensaje: string | null;
  alumno_id: string | null;
  documento_actual?: string | null;
  documento_cola?: string | null;
}

const PREFLIGHT_UI: Record<string, { label: string; blocking: boolean }> = {
  documento_faltante: { label: "⚠ Datos fiscales incompletos", blocking: true },
  documento_invalido: { label: "⚠ Documento inválido", blocking: true },
  cliente_sin_identidad: { label: "⚠ Sin ficha de cliente", blocking: true },
  tipo_inconsistente: { label: "Tipo de documento inconsistente", blocking: false },
};

import type { BillingPeriod } from "@/lib/billingPeriod";
const PAGE_SIZE = 50;

type SourceKind = "suscripcion" | "reservation_payment" | "store_order" | "store_preorder";

const SOURCE_UI: Record<string, { label: string; color: string; group: "escuela" | "viajes" | "tienda" }> = {
  suscripcion: { label: "Escuela", color: "bg-blue-500/10 text-blue-500 border-blue-500/30", group: "escuela" },
  reservation_payment: { label: "Viajes", color: "bg-purple-500/10 text-purple-500 border-purple-500/30", group: "viajes" },
  store_order: { label: "Tienda", color: "bg-amber-500/10 text-amber-500 border-amber-500/30", group: "tienda" },
  store_preorder: { label: "Preventa", color: "bg-amber-500/10 text-amber-500 border-amber-500/30", group: "tienda" },
};

const GROUP_SOURCES: Record<string, SourceKind[]> = {
  escuela: ["suscripcion"],
  viajes: ["reservation_payment"],
  tienda: ["store_order", "store_preorder"],
};

const COLS =
  "id, source, referencia_tipo, referencia_id, alumno_id, cliente_nombre, cliente_cuit, concepto, monto, moneda, segmento, metodo_pago, origen_registro, pagado_at, estado, factura_id, emisor_resuelto_id, emisor_origen, cuenta_mp_id, servicio_desde, servicio_hasta, auto_estado, auto_motivo, circuito, excluida_facturacion, exclusion_por, exclusion_at, reinclusion_por, reinclusion_at";

interface ColaRow {
  id: string;
  source: string;
  referencia_tipo: string;
  referencia_id: string;
  alumno_id: string | null;
  cliente_nombre: string;
  cliente_cuit: string | null;
  concepto: string;
  monto: number;
  moneda: string;
  segmento: string | null;
  metodo_pago: string | null;
  origen_registro: string | null;
  pagado_at: string;
  estado: string;
  factura_id: string | null;
  factura_estado?: string | null;
  factura_cae?: string | null;
  emisor_resuelto_id?: string | null;
  emisor_origen?: string | null;
  cuenta_mp_id?: string | null;
  servicio_desde?: string | null;
  servicio_hasta?: string | null;
  auto_estado?: string | null;
  circuito?: string | null;
  auto_motivo?: string | null;
  excluida_facturacion: boolean;
  exclusion_por: string | null;
  exclusion_at: string | null;
  reinclusion_por: string | null;
  reinclusion_at: string | null;
}

export function TrayPendientes({ onChanged, refreshKey = 0, period }: { onChanged?: () => void; refreshKey?: number; period?: BillingPeriod }) {
  const periodStart = period?.startIso, periodEnd = period?.endIso;
  const [params, setParams] = useSearchParams();
  const { search, origen, estado: queueFilter } = readBillingNavigation(params);
  const setFilter = (key: "q" | "origen" | "estado", value: string) =>
    setParams((current) => updateBillingNavigation(current, key, value), { replace: true });
  const [rows, setRows] = useState<ColaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [debounced, setDebounced] = useState(search.trim());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [emisores, setEmisores] = useState<any[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState<BulkFacturaRow[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [preflight, setPreflight] = useState<Map<string, PreflightRow>>(new Map());
  const [cuentas, setCuentas] = useState<Map<string, string>>(new Map());
  const [overrideRow, setOverrideRow] = useState<ColaRow | null>(null);
  const generation = useRef(0);
  const pages = useRef(1);
  const previousFilter = useRef("");
  const busy = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = useCallback(
    async (from: number, size = PAGE_SIZE): Promise<ColaRow[]> => {
      let q = supabase
        .from("facturacion_cola" as any)
        .select(COLS)
        .eq("estado", queueFilter === "excluida" ? "excluida" : "pendiente")
        .order("pagado_at", { ascending: false })
        .range(from, from + size - 1);

      // Los viajes internacionales cobrados en EUR/USD se controlan aparte de la cola operativa en pesos.
      if (queueFilter === "pendiente") q = q.eq("circuito", "operativa");
      if (queueFilter === "moneda_extranjera") q = q.eq("circuito", "control_moneda_extranjera");
      if (periodStart && periodEnd) q = q.gte("pagado_at", periodStart).lt("pagado_at", periodEnd);
      if (origen !== "todos") q = q.in("source", GROUP_SOURCES[origen]);
      if (debounced) q = q.or(`cliente_nombre.ilike.%${debounced}%,concepto.ilike.%${debounced}%`);

      const { data, error } = await q;
      if (error) throw error;
      const base = ((data as any[]) || []).map((r) => ({ ...r, monto: Number(r.monto || 0) })) as ColaRow[];

      // Estado de facturas en UNA sola consulta (evita N+1 en el listado)
      const ids = Array.from(new Set(base.map((r) => r.factura_id).filter(Boolean))) as string[];
      if (ids.length > 0) {
        const { data: facs, error: facturaError } = await supabase.from("facturas").select("id, estado, cae").in("id", ids);
        if (facturaError) throw facturaError;
        const map = new Map((facs || []).map((f: any) => [f.id, f]));
        base.forEach((r) => {
          const f = r.factura_id ? map.get(r.factura_id) : null;
          r.factura_estado = f?.estado ?? null;
          r.factura_cae = f?.cae ?? null;
        });
      }
      return base;
    },
    [origen, debounced, queueFilter, periodStart, periodEnd],
  );

  const load = useCallback(async () => {
    const request = ++generation.current;
    const filterKey = JSON.stringify([origen, debounced, queueFilter, periodStart, periodEnd]);
    const reset = previousFilter.current !== filterKey;
    previousFilter.current = filterKey;
    if (reset) pages.current = 1;
    const size = pages.current * PAGE_SIZE;
    busy.current = true;
    setLoading(reset);
    setRefreshing(true);
    setLoadingMore(false);
    setSelected(new Set());
    try {
      const [page, emisoresRes, preflightRes, cuentasRes] = await Promise.all([
        fetchPage(0, size),
        supabase
          .from("emisores_fiscales")
          .select("id, nombre_fiscal, cuit, punto_venta, activo, tiene_credenciales, limite_anual_ars")
          .eq("activo", true),
        supabase.rpc("preflight_facturacion_cola" as any, {}),
        supabase.from("cuentas_mp" as any).select("id, nombre"),
      ]);
      if (request !== generation.current) return;
      for (const result of [emisoresRes, preflightRes, cuentasRes]) {
        if (result.error) throw result.error;
      }
      setCuentas(new Map(((cuentasRes.data as any[]) || []).map((c) => [c.id, c.nombre])));
      setEmisores((emisoresRes.data as any[]) || []);
      setPreflight(
        new Map(((preflightRes.data as any[]) || []).map((p: PreflightRow) => [p.cola_id, p])),
      );
      const pf = new Map(((preflightRes.data as PreflightRow[]) || []).map((p) => [p.cola_id, p]));
      setRows(page.map((row) => {
        const current = pf.get(row.id);
        return current ? { ...row, cliente_cuit: current.documento_actual ?? current.documento_cola ?? null } : row;
      }));
      setHasMore(page.length === size);
    } catch (e: any) {
      if (request === generation.current) toast({ title: "Error al cargar pendientes", description: e.message, variant: "destructive" });
    } finally {
      if (request === generation.current) {
        busy.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [fetchPage, origen, debounced, queueFilter]);

  useEffect(() => {
    void load();
    return () => { generation.current++; };
  }, [load, refreshKey]);

  const loadMore = async () => {
    if (busy.current) return;
    const request = ++generation.current;
    busy.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchPage(rows.length);
      if (request !== generation.current) return;
      pages.current++;
      setRows((prev) => [...prev, ...page]);
      setHasMore(page.length === PAGE_SIZE);
    } catch (e: any) {
      if (request === generation.current) toast({ title: "Error al cargar más cobros", description: e.message, variant: "destructive" });
    } finally {
      if (request === generation.current) { busy.current = false; setLoadingMore(false); }
    }
  };

  const handleRebuild = async () => {
    setRebuilding(true);
    try {
      const { data, error } = await supabase.rpc("rebuild_facturacion_cola" as any, {});
      if (error) throw error;
      toast({ title: "Cola actualizada", description: `Se agregaron ${(data as any)?.inserted ?? 0} cobros nuevos y se conciliaron ${(data as any)?.reconciled ?? 0} con su pago de origen.` });
      await load();
      onChanged?.();
    } catch (e: any) {
      toast({ title: "Error al refrescar la cola", description: e.message, variant: "destructive" });
    } finally {
      setRebuilding(false);
    }
  };

  const isBlocked = useCallback(
    (id: string) => {
      const p = preflight.get(id);
      return !!p && !!PREFLIGHT_UI[p.clase]?.blocking;
    },
    [preflight],
  );

  const selectable = useMemo(() => rows.filter(canChangeBillingExclusion), [rows]);
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.id));

  const toInvoiceSource = (r: ColaRow): InvoiceSource => ({
    alumno_id: r.alumno_id ?? "",
    cliente_nombre: r.cliente_nombre,
    cliente_cuit: r.cliente_cuit,
    concepto: r.concepto,
    monto: r.monto,
    moneda: r.moneda,
    referencia_tipo: r.referencia_tipo as InvoiceSource["referencia_tipo"],
    referencia_id: r.referencia_id,
    segmento: (r.segmento as any) || "escuela",
    metodo_pago: r.metodo_pago ?? undefined,
    origen_registro: r.origen_registro ?? undefined,
    facturacion_cola_id: r.id,
  });

  const handleBulk = async () => {
    const targets = rows.filter((r) => selected.has(r.id) && canInvoiceQueueRow(r) && !isBlocked(r.id));
    if (targets.length === 0) return;
    setPreparing(true);
    try {
      const prepared: BulkFacturaRow[] = [];
      const fallos: string[] = [];
      let alreadyEmitted = 0;

      for (const r of targets) {
        if (isFacturaEmitida({ estado: r.factura_estado, cae: r.factura_cae })) { alreadyEmitted++; continue; }

        const src = toInvoiceSource(r);
        const { data, error } = await supabase.functions.invoke("auto-facturar", {
          body: {
            alumno_id: src.alumno_id,
            concepto: src.concepto,
            monto: src.monto,
            moneda: src.moneda ?? "ARS",
            referencia_tipo: src.referencia_tipo,
            referencia_id: src.referencia_id,
            segmento: src.segmento,
            metodo_pago: src.metodo_pago ?? undefined,
            origen_registro: src.origen_registro ?? undefined,
            facturacion_cola_id: r.id,
          },
        });
        if (error || (data as any)?.error) {
          const msg = await edgeFunctionErrorMessage(error, data as any);
          console.warn("auto-facturar falló para", r.id, msg);
          fallos.push(`${r.cliente_nombre}: ${msg}`);
          continue;
        }
        if ((data as any)?.emitted) { alreadyEmitted++; continue; }

        // Recuperar SIEMPRE por el vínculo exacto con la fila de cola
        const { data: fac } = await supabase
          .from("facturas")
          .select("id, condicion_fiscal")
          .eq("facturacion_cola_id", r.id)
          .maybeSingle();
        if (!fac?.id) {
          fallos.push(`${r.cliente_nombre}: no se encontró la factura preparada`);
          continue;
        }

        // Misma precedencia que el modal individual (override > resuelto > regla central).
        const sug = await resolverEmisorCobro(
          { facturacion_cola_id: r.id, segmento: r.segmento },
          emisores.filter((e: any) => e.activo !== false).map((e: any) => e.id),
        );
        prepared.push({
          id: fac.id,
          cliente_nombre: r.cliente_nombre,
          cliente_cuit: r.cliente_cuit,
          condicion_fiscal: (fac as any).condicion_fiscal || "consumidor_final",
          concepto: r.concepto,
          monto: r.monto,
          referencia_tipo: r.referencia_tipo,
          kind: "sin_factura",
          emisor_id: sug.emisorId,
          emisor_nombre: emisores.find((e) => e.id === sug.emisorId)?.nombre_fiscal ?? null,
          cuenta_mp_id: r.cuenta_mp_id ?? null,
          auto_estado: r.auto_estado ?? null,
          fecha: r.pagado_at ?? null,
        });
      }

      if (fallos.length > 0) {
        toast({
          title: `${fallos.length} cobro(s) no se pudieron preparar`,
          description: fallos.slice(0, 3).join(" · ") + (fallos.length > 3 ? ` · y ${fallos.length - 3} más` : ""),
          variant: "destructive",
        });
      }

      if (prepared.length === 0) {
        if (fallos.length === 0) {
          toast({
            title: "Nada para facturar",
            description: alreadyEmitted > 0 ? `${alreadyEmitted} ya estaban facturadas.` : "No había cobros pendientes en la selección.",
          });
        }
        return;
      }

      setBulkRows(prepared);
      setBulkOpen(true);
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div className="space-y-4">
      <RuteoUnidadCard onChanged={load} />
      <FacturacionAutoConfigCard onChanged={load} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Buscar cliente o concepto..." value={search} onChange={(e) => setFilter("q", e.target.value)} className="pl-9" />
        </div>
        <Select value={origen} onValueChange={(v) => setFilter("origen", v)}>
          <SelectTrigger className="w-40" aria-label="Origen de los cobros"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            <SelectItem value="escuela">Escuela</SelectItem>
            <SelectItem value="viajes">Viajes</SelectItem>
            <SelectItem value="tienda">Tienda</SelectItem>
          </SelectContent>
        </Select>
        <Select value={queueFilter} onValueChange={(value) => setFilter("estado", value)}>
          <SelectTrigger className="w-52" aria-label="Estado de la cola"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pendiente">Pendientes</SelectItem>
            <SelectItem value="moneda_extranjera">Control moneda extranjera</SelectItem>
            <SelectItem value="excluida">Excluidos</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="ghost" size="sm" onClick={load} disabled={refreshing}>
          <RefreshCw className={`w-4 h-4 mr-1 ${refreshing ? "animate-spin" : ""}`} /> Actualizar
        </Button>
        <Button variant="secondary" size="sm" onClick={handleRebuild} disabled={rebuilding}>
          {rebuilding ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Database className="w-4 h-4 mr-1" />}
          Buscar cobros nuevos
        </Button>
      </div>

      {queueFilter === "moneda_extranjera" && (
        <div className="rounded-lg border border-yellow-500/40 bg-yellow-500/5 px-3 py-2 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Control contable en moneda extranjera</p>
          <p>Cobros de viajes internacionales en EUR o USD. No entran en la facturación automática en pesos ni se cuentan como errores. Siguen registrados y pendientes de revisión fiscal manual: no implica exención.</p>
        </div>
      )}

      {selectable.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <Checkbox
              checked={allSelected ? true : selected.size > 0 ? "indeterminate" : false}
              onCheckedChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((r) => r.id)))}
            />
            <span className="text-muted-foreground">
              {selected.size > 0 ? `${selected.size} seleccionado(s)` : `Seleccionar todos (${selectable.length})`}
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
          <QueueExclusionAction ids={[...selected]} excluded={queueFilter === "excluida"} disabled={preparing || refreshing}
            onDone={() => { void load(); onChanged?.(); }} />
          {queueFilter === "pendiente" && <Button size="sm" onClick={handleBulk} disabled={preparing || refreshing || !rows.some((r) => selected.has(r.id) && canInvoiceQueueRow(r) && !isBlocked(r.id))}>
            {preparing ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <FileText className="w-4 h-4 mr-1" />}
            Facturar seleccionados {selected.size > 0 && `(${selected.size})`}
          </Button>}
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground text-center py-8">Cargando cobros...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">{queueFilter === "excluida" ? "No hay cobros excluidos de facturación" : queueFilter === "moneda_extranjera" ? "No hay cobros en control de moneda extranjera" : "No hay cobros pendientes de facturar"}{period ? ` cobrados en ${period.label}. Probá con otro período.` : "."}</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const ui = SOURCE_UI[r.source] || { label: r.source, color: "bg-muted text-muted-foreground border-border", group: "escuela" as const };
            const fecha = new Date(r.pagado_at).toLocaleDateString("es-AR", {
              day: "numeric", month: "short", year: "numeric", timeZone: "America/Argentina/Buenos_Aires",
            });
            const emitida = isFacturaEmitida({ estado: r.factura_estado, cae: r.factura_cae });
            const pf = preflight.get(r.id);
            const pfUi = pf ? PREFLIGHT_UI[pf.clase] : undefined;
            const blocked = !!pfUi?.blocking;
            const excluded = isBillingExcluded(r);
            return (
              <div key={r.id} className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                {canChangeBillingExclusion(r) && (
                  <Checkbox
                    checked={selected.has(r.id)}
                    onCheckedChange={() =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        next.has(r.id) ? next.delete(r.id) : next.add(r.id);
                        return next;
                      })
                    }
                    className="shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">{r.cliente_nombre}</p>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${ui.color}`}>{ui.label}</span>
                    {emitida && <Badge variant="default" className="text-[10px]">Facturada</Badge>}
                    {r.circuito === "control_moneda_extranjera" && <Badge variant="outline" className="text-[10px] text-yellow-600 border-yellow-500/40">Control moneda extranjera</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{r.concepto}</p>
                  {r.exclusion_at && <p className="text-xs text-muted-foreground">Excluido: {new Date(r.exclusion_at).toLocaleString("es-AR")} · Usuario {r.exclusion_por}</p>}
                  {r.reinclusion_at && <p className="text-xs text-muted-foreground">Reincluido: {new Date(r.reinclusion_at).toLocaleString("es-AR")} · Usuario {r.reinclusion_por}</p>}
                  {pfUi && (
                    <div className={`flex items-center gap-1.5 text-xs ${blocked ? "text-destructive" : "text-yellow-600"}`}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{pfUi.label}</span>
                      {pf?.mensaje && <span className="text-muted-foreground hidden sm:inline">· {pf.mensaje}</span>}
                      {r.alumno_id && (
                        <Link {...billingStudentLink(r.alumno_id)} className="underline font-medium">
                          Abrir ficha
                        </Link>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                    <span>{fecha}</span>
                    {r.metodo_pago && <span className="bg-muted px-1.5 py-0.5 rounded">{r.metodo_pago}</span>}
                    <span>Período {periodoLabel(r.servicio_desde, r.servicio_hasta)}</span>
                    <span>{r.moneda}</span>
                  </div>
                  {(() => {
                    const est = autoEstadoUi(r.auto_estado);
                    const emisorNombre = emisores.find((e) => e.id === r.emisor_resuelto_id)?.nombre_fiscal;
                    const toneCls = est.tone === "error" ? "text-destructive border-destructive/40"
                      : est.tone === "warn" ? "text-yellow-600 border-yellow-500/40"
                      : est.tone === "ok" ? "text-emerald-600 border-emerald-500/40" : "text-muted-foreground";
                    return (
                      <div className="flex items-center gap-2 text-xs flex-wrap">
                        <Badge variant="outline" className={`text-[10px] ${toneCls}`}>{est.label}</Badge>
                        <span className="text-foreground">Emisor: {emisorNombre ?? "sin determinar"}</span>
                        <span className="text-muted-foreground">
                          · {emisorOrigenLabel(r.emisor_origen)}
                          {r.cuenta_mp_id && ` · cuenta ${cuentas.get(r.cuenta_mp_id) ?? "MP"}`}
                        </span>
                        {r.auto_motivo && <span className="text-muted-foreground">· {r.auto_motivo}</span>}
                        {!excluded && !blocked && r.auto_estado === "requiere_datos_fiscales" && (
                          <span className="text-muted-foreground">Datos fiscales actualizados. Reprocesar para reevaluar el estado automático.</span>
                        )}
                        {!excluded && !emitida && r.auto_estado !== "emitiendo" && (
                          <button type="button" className="underline font-medium" onClick={() => setOverrideRow(r)}>
                            Cambiar emisor
                          </button>
                         )}
                         {!excluded && !emitida && ["requiere_datos_fiscales", "requiere_revision_emisor", "error_manual"].includes(r.auto_estado ?? "") && (
                           <button
                             type="button"
                             className="underline font-medium text-primary"
                             title="Después de corregir DNI/CUIT o condición fiscal en la ficha, volvé a evaluar este cobro"
                             onClick={async () => {
                               const { error } = await supabase.rpc("reevaluar_facturacion_cola" as any, { p_ids: [r.id] });
                               if (error) toast({ title: "No se pudo reprocesar", description: error.message, variant: "destructive" });
                               else { toast({ title: "Cobro reevaluado", description: "Se revisaron de nuevo los datos fiscales y el emisor." }); load(); }
                             }}
                           >
                             Reprocesar
                           </button>
                         )}
                      </div>
                    );
                  })()}
                </div>
                <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                  <p className="text-sm font-bold tabular-nums">{formatPrice(r.monto, r.moneda as any)}</p>
                  {canChangeBillingExclusion(r) && <QueueExclusionAction ids={[r.id]} excluded={excluded}
                    disabled={preparing || refreshing} onDone={() => { void load(); onChanged?.(); }} />}
                  {excluded ? <Badge variant="secondary">Excluido de facturación</Badge> : !canInvoiceQueueRow(r) ? <Badge variant="outline">{emitida ? "Facturada" : "Emisión en curso"}</Badge> : blocked ? (
                    <span className="text-xs text-destructive font-medium">Completá los datos fiscales</span>
                  ) : refreshing ? <span className="text-xs text-muted-foreground">Actualizando datos fiscales…</span> : r.alumno_id ? (
                    <BillingInvoiceLauncher
                      source={toInvoiceSource(r)}
                      variant="default"
                      existingFactura={r.factura_id ? { id: r.factura_id, estado: r.factura_estado ?? null, cae: r.factura_cae ?? null } : null}
                      onEmitted={() => { load(); onChanged?.(); }}
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">Sin ficha de cliente</span>
                  )}
                </div>
              </div>
            );
          })}

          {hasMore && (
            <div className="pt-2 text-center">
              <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore || refreshing}>
                {loadingMore ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null} Cargar más
              </Button>
            </div>
          )}
        </div>
      )}

      {overrideRow && (
        <ColaEmisorOverrideDialog
          open={!!overrideRow}
          onOpenChange={(o) => { if (!o) setOverrideRow(null); }}
          colaId={overrideRow.id}
          clienteNombre={overrideRow.cliente_nombre}
          emisorActualId={overrideRow.emisor_resuelto_id ?? null}
          emisores={emisores}
          onDone={load}
        />
      )}

      <BulkInvoiceModal
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        rows={bulkRows}
        emisores={emisores}
        onDone={() => { load(); onChanged?.(); }}
      />
    </div>
  );
}
