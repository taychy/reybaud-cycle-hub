/** Modo sombra del asistente de egresos: propuestas puras, sin escrituras.
 * Regla: nunca proponer con certeza solo por monto; la clave es el
 * identificador del destinatario (collector id) o su nombre normalizado. */

export type EgresoTipo = "obligacion" | "gasto" | "transferencia_propia" | "devolucion" | "posponer";
export type Confianza = "alta" | "media" | "baja";

export interface EgresoAnswer {
  tipo: EgresoTipo;
  ejecucionId?: string | null;
  periodo?: string | null;
  categoria?: string | null;
  unidad?: string | null;
}

export interface HistEntry { key: string; categoria: string | null; unidad: string | null }
export interface EjecCandidate { id: string; mes: string | null; proveedor: string | null; concepto: string | null; estado: string | null }

export interface ProposalCtx {
  historial: HistEntry[];
  session: Record<string, EgresoAnswer>;
  cuentasPropias: string[];
  devolucionIds: Set<string>;
  ejecuciones: EjecCandidate[];
  ai?: { tipo: "agenda" | "nuevo"; ejecucion_id?: string | null; categoria?: string; unidad_negocio?: string; motivo?: string } | null;
}

export interface Proposal { answer: EgresoAnswer | null; confianza: Confianza; explicacion: string }

export function normKey(s: string | null | undefined): string {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function recipientKey(collectorId: string | null | undefined, contraparte: string | null | undefined): string | null {
  if (collectorId) return `id:${collectorId}`;
  const n = normKey(contraparte);
  return n.length >= 3 ? `n:${n}` : null;
}

export function proposeEgreso(mov: { id: string; fecha: string }, key: string | null, contraparte: string | null, ctx: ProposalCtx): Proposal {
  if (ctx.devolucionIds.has(mov.id)) return { answer: { tipo: "devolucion" }, confianza: "alta", explicacion: "Ya está registrado como devolución." };
  if (key && ctx.session[key]) return { answer: ctx.session[key], confianza: "alta", explicacion: "Respondiste lo mismo para este destinatario en esta sesión." };
  const cn = normKey(contraparte);
  if (cn && ctx.cuentasPropias.some((c) => { const k = normKey(c); return k.length >= 3 && (cn.includes(k) || k.includes(cn)); }))
    return { answer: { tipo: "transferencia_propia" }, confianza: "media", explicacion: "El destinatario coincide con una cuenta propia." };
  const mes = mov.fecha.slice(0, 7);
  if (cn.length >= 3) {
    const cands = ctx.ejecuciones.filter((e) => e.estado !== "pagado" && e.mes?.slice(0, 7) === mes && normKey(e.proveedor).length >= 3 && (cn.includes(normKey(e.proveedor)) || normKey(e.proveedor).includes(cn)));
    if (cands.length === 1) return { answer: { tipo: "obligacion", ejecucionId: cands[0].id, periodo: mes }, confianza: "media", explicacion: `El destinatario coincide con el proveedor de "${cands[0].concepto ?? "obligación"}" de ${mes}.` };
  }
  if (key) {
    const h = ctx.historial.filter((x) => x.key === key && x.categoria);
    if (h.length) {
      const cats = new Set(h.map((x) => `${x.categoria}|${x.unidad ?? ""}`));
      const [categoria, unidad] = h[0].categoria ? [h[0].categoria, h[0].unidad] : [null, null];
      if (cats.size === 1) return { answer: { tipo: "gasto", categoria, unidad }, confianza: h.length >= 2 ? "alta" : "media", explicacion: `Este destinatario se categorizó ${h.length} ${h.length === 1 ? "vez" : "veces"} como ${categoria}.` };
      return { answer: { tipo: "gasto", categoria, unidad }, confianza: "baja", explicacion: "El historial de este destinatario tiene categorías distintas." };
    }
  }
  if (ctx.ai) {
    const a: EgresoAnswer = ctx.ai.tipo === "agenda" && ctx.ai.ejecucion_id
      ? { tipo: "obligacion", ejecucionId: ctx.ai.ejecucion_id, periodo: mes }
      : { tipo: "gasto", categoria: ctx.ai.categoria ?? null, unidad: ctx.ai.unidad_negocio ?? null };
    return { answer: a, confianza: "baja", explicacion: `Sugerencia IA: ${ctx.ai.motivo ?? "sin explicación"}. Confirmá antes.` };
  }
  return { answer: null, confianza: "baja", explicacion: "Sin datos suficientes del destinatario; necesitamos tu respuesta." };
}

/** Respuesta completa para avanzar: obligación requiere candidato+período; gasto requiere categoría+unidad. */
export function isAnswerComplete(a: EgresoAnswer | null | undefined): boolean {
  if (!a) return false;
  if (a.tipo === "obligacion") return !!a.ejecucionId && !!a.periodo;
  if (a.tipo === "gasto") return !!a.categoria && !!a.unidad;
  return true;
}

/** Aprendizaje solo de sesión: nunca guarda obligaciones (cambian por período) ni "posponer". */
export function learn(session: Record<string, EgresoAnswer>, key: string | null, a: EgresoAnswer): Record<string, EgresoAnswer> {
  if (!key || a.tipo === "posponer" || a.tipo === "obligacion") return session;
  return { ...session, [key]: a };
}
