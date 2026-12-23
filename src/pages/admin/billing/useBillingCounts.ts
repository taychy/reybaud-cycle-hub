import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { emittedPeriodFilter, type BillingPeriod } from "@/lib/billingPeriod";

export type BillingCounts = {
  pendientes: number;
  /** Pendientes de viajes internacionales en EUR/USD: control contable aparte, no son errores. */
  monedaExtranjera: number;
  problemas: number;
  emitidasPeriodo: number;
  loading: boolean;
  refresh: () => Promise<void>;
};

const CHUNK = 150;
const chunks = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

/**
 * Pendientes del período (por fecha de cobro) sin los que ya tienen una factura emitida con CAE,
 * el mismo criterio de exclusión del tablero. Solo lectura.
 */
async function countPendientes(period: BillingPeriod): Promise<number> {
  const rows: { id: string; factura_id: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("facturacion_cola" as any).select("id, factura_id")
      .eq("estado", "pendiente").eq("circuito", "operativa").gte("pagado_at", period.startIso).lt("pagado_at", period.endIso)
      .order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    rows.push(...((data as any[]) || []));
    if (!data || data.length < 1000) break;
  }
  if (rows.length === 0) return 0;
  const emitted = () => (supabase as any).from("facturas").select("id, facturacion_cola_id").eq("estado", "emitida").not("cae", "is", null);
  const facturaIds = [...new Set(rows.map((r) => r.factura_id).filter(Boolean))] as string[];
  const results = await Promise.all([
    ...chunks(rows.map((r) => r.id)).map((ids) => emitted().in("facturacion_cola_id", ids)),
    ...chunks(facturaIds).map((ids) => emitted().in("id", ids)),
  ]);
  const byCola = new Set<string>(), byFactura = new Set<string>();
  for (const { data, error } of results as { data: any[] | null; error: any }[]) {
    if (error) throw error;
    ((data as any[]) || []).forEach((f) => { byFactura.add(f.id); if (f.facturacion_cola_id) byCola.add(f.facturacion_cola_id); });
  }
  return rows.filter((r) => !byCola.has(r.id) && !(r.factura_id && byFactura.has(r.factura_id))).length;
}

async function countMonedaExtranjera(period: BillingPeriod): Promise<number> {
  const { count, error } = await supabase.from("facturacion_cola" as any).select("id", { count: "exact", head: true })
    .eq("estado", "pendiente").eq("circuito", "control_moneda_extranjera").gte("pagado_at", period.startIso).lt("pagado_at", period.endIso);
  if (error) throw error;
  return count ?? 0;
}

async function countFacturas(apply: (q: any) => any): Promise<number> {
  const { count, error } = await apply(supabase.from("facturas").select("id", { count: "exact", head: true }));
  if (error) throw error;
  return count ?? 0;
}

/** Contadores del tablero de Facturación para el período elegido. Solo lecturas. */
export function useBillingCounts(refreshKey: number, period: BillingPeriod): BillingCounts {
  const [state, setState] = useState({ pendientes: 0, monedaExtranjera: 0, problemas: 0, emitidasPeriodo: 0 });
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const { startIso, endIso } = period;

  const load = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    try {
      const [pendientes, monedaExtranjera, problemas, emitidasPeriodo] = await Promise.all([
        countPendientes(period),
        countMonedaExtranjera(period),
        countFacturas((q) => q.or("estado.eq.error,and(estado.eq.emitida,cae.is.null)").gte("created_at", startIso).lt("created_at", endIso)),
        countFacturas((q) => q.eq("estado", "emitida").not("cae", "is", null).or(emittedPeriodFilter(period))),
      ]);
      if (request === generation.current) setState({ pendientes, monedaExtranjera, problemas, emitidasPeriodo });
    } catch {
      // Un error de lectura no inventa cifras: se conservan las últimas válidas.
    } finally {
      if (request === generation.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startIso, endIso]);

  useEffect(() => {
    void load();
    return () => { generation.current++; };
  }, [load, refreshKey]);

  return { ...state, loading, refresh: load };
}
