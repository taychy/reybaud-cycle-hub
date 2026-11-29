/** Fecha local Argentina (YYYY-MM-DD), sin deriva de zona horaria. */
export function todayAR(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(now);
}

/** Primer día del mes siguiente a `today` (YYYY-MM-DD). */
export function firstOfNextMonth(today: string): string {
  const [y, m] = today.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

export function fmtDateAR(iso: string): string {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

export interface ScheduledRow { plan_id: string; precio_nuevo: number; fecha_vigencia: string | null; programado: boolean; aplicado_at?: string | null }

/** Próxima tarifa programada estrictamente futura por plan; nunca una ya vigente. */
export function nextScheduledByPlan(rows: ScheduledRow[], today: string): Record<string, { precio: number; fecha: string }> {
  const out: Record<string, { precio: number; fecha: string }> = {};
  for (const r of rows) {
    if (!r.programado || !r.fecha_vigencia || r.fecha_vigencia.slice(0, 10) <= today) continue;
    const f = r.fecha_vigencia.slice(0, 10);
    if (!out[r.plan_id] || f < out[r.plan_id].fecha) out[r.plan_id] = { precio: Number(r.precio_nuevo), fecha: f };
  }
  return out;
}

/** Unidad pública: mensualidad "/mes"; clase o sesión suelta "por clase / sesión". */
export function priceUnit(p: { frecuencia?: string | null; tipo_consumo?: string | null }): string {
  return p.tipo_consumo === "bono" || p.frecuencia === "personalizada" ? "por clase / sesión" : "/mes";
}

/** Planes internos que no deben verse en el catálogo público (sin tocar su visibilidad). */
export function isInternalCatalogPlan(p: { nombre: string; categoria?: string | null }): boolean {
  return p.categoria === "pausa" || /\btest\b/i.test(p.nombre);
}
