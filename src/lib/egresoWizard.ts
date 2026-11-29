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
  subcategoria?: string | null;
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

/** Catálogo exclusivo del modo sombra. No sustituye las categorías de la base. */
export const CATEGORIAS_EGRESO = [
  { nombre: "Sueldos y profesionales", subcategorias: ["Sueldos", "Variables", "Profesores", "Honorarios"] },
  { nombre: "Locales y servicios", subcategorias: ["Alquiler", "Oficina", "Servicios", "Mantenimiento"] },
  { nombre: "Vehículos y traslados", subcategorias: ["Peajes", "Combustible", "Seguros", "Reparaciones", "Traslados"] },
  { nombre: "Tecnología", subcategorias: ["Software", "Internet", "Telefonía", "Equipos"] },
  { nombre: "Compras e insumos", subcategorias: ["Insumos", "Equipamiento", "Compras generales"] },
  { nombre: "Marketing y ventas", subcategorias: ["Publicidad", "Promoción", "Ventas"] },
  { nombre: "Impuestos y comisiones", subcategorias: ["Impuestos", "Tasas", "Comisiones"] },
  { nombre: "Educación y bienestar", subcategorias: ["Formación", "Educación", "Salud", "Bienestar"] },
] as const;

export function normKey(s: string | null | undefined): string {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const CATEGORIA_LEGACY: Record<string, [string, string | null]> = {
  sueldos: ["Sueldos y profesionales", "Sueldos"],
  "sueldos variables": ["Sueldos y profesionales", "Variables"],
  "profesores liquidaciones": ["Sueldos y profesionales", "Profesores"],
  honorarios: ["Sueldos y profesionales", "Honorarios"],
  alquiler: ["Locales y servicios", "Alquiler"],
  oficina: ["Locales y servicios", "Oficina"],
  servicios: ["Locales y servicios", "Servicios"],
  vehiculo: ["Vehículos y traslados", null],
  software: ["Tecnología", "Software"],
  insumos: ["Compras e insumos", "Insumos"],
  marketing: ["Marketing y ventas", null],
  impuestos: ["Impuestos y comisiones", "Impuestos"],
  comisiones: ["Impuestos y comisiones", "Comisiones"],
  educacion: ["Educación y bienestar", "Educación"],
};

/** Solo las equivalencias inequívocas. Otros, Personal, Tarjetas, MP, etc. requieren revisión. */
export function categoriaSimplificada(valor: string | null | undefined): { categoria: string; subcategoria: string | null } | null {
  const clave = normKey(valor);
  const actual = CATEGORIAS_EGRESO.find((c) => normKey(c.nombre) === clave);
  if (actual) return { categoria: actual.nombre, subcategoria: null };
  const alias = CATEGORIA_LEGACY[clave];
  return alias ? { categoria: alias[0], subcategoria: alias[1] } : null;
}

export function subcategoriaPorOperacion(operacion: string | null | undefined): string | null {
  const valor = normKey(operacion);
  return valor.includes("peajes") || valor.includes("tolls paygo") ? "Peajes" : null;
}

export function recipientKey(collectorId: string | null | undefined, contraparte: string | null | undefined): string | null {
  if (collectorId) return `id:${collectorId}`;
  const n = normKey(contraparte);
  return n.length >= 3 ? `n:${n}` : null;
}

export function proposeEgreso(mov: { id: string; fecha: string; operacion?: string | null }, key: string | null, contraparte: string | null, ctx: ProposalCtx): Proposal {
  if (ctx.devolucionIds.has(mov.id)) return { answer: { tipo: "devolucion" }, confianza: "alta", explicacion: "Ya está registrado como devolución." };
  const subcategoriaMp = subcategoriaPorOperacion(mov.operacion);
  if (key && ctx.session[key]) {
    const anterior = ctx.session[key];
    if (!subcategoriaMp || (anterior.tipo === "gasto" && anterior.categoria === "Vehículos y traslados"))
      return { answer: anterior, confianza: "alta", explicacion: "Repetiste esta clasificación para la misma contraparte durante esta revisión." };
    return { answer: { tipo: "gasto", categoria: "Vehículos y traslados", subcategoria: subcategoriaMp, unidad: null }, confianza: "baja", explicacion: "La operación informada por Mercado Pago no coincide con la respuesta anterior. Revisá este movimiento." };
  }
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
      const mapeadas = h.map((x) => ({ ...x, normalizada: categoriaSimplificada(x.categoria) }));
      const categorias = new Set(mapeadas.map((x) => x.normalizada?.categoria ?? "sin_equivalencia"));
      if (categorias.size === 1 && !categorias.has("sin_equivalencia")) {
        const categoria = mapeadas[0].normalizada!.categoria;
        const unidades = new Set(mapeadas.map((x) => x.unidad ?? ""));
        const unidad = unidades.size === 1 ? (mapeadas[0].unidad || null) : null;
        if (subcategoriaMp && categoria !== "Vehículos y traslados")
          return { answer: { tipo: "gasto", categoria: "Vehículos y traslados", subcategoria: subcategoriaMp, unidad: null }, confianza: "baja", explicacion: "Mercado Pago informa peajes, pero el historial del destinatario indica otro rubro. Revisá antes de confirmar." };
        const subcategorias = new Set(mapeadas.map((x) => x.normalizada?.subcategoria).filter(Boolean));
        const subcategoria = subcategoriaMp ?? (subcategorias.size === 1 ? Array.from(subcategorias)[0] : null);
        return {
          answer: { tipo: "gasto", categoria, subcategoria, unidad },
          confianza: h.length >= 2 && !!unidad ? "alta" : "media",
          explicacion: `El identificador de esta contraparte tiene ${h.length} ${h.length === 1 ? "registro previo" : "registros previos"} en ${categoria}${subcategoriaMp ? "; Mercado Pago identifica la operación como peaje" : ""}.${!unidad ? " La unidad de negocio necesita confirmación." : ""}`,
        };
      }
      return { answer: subcategoriaMp ? { tipo: "gasto", categoria: "Vehículos y traslados", subcategoria: subcategoriaMp, unidad: null } : null, confianza: "baja", explicacion: "El historial tiene categorías ambiguas o diferentes; necesitamos que revises este movimiento." };
    }
  }
  if (subcategoriaMp) return { answer: { tipo: "gasto", categoria: "Vehículos y traslados", subcategoria: subcategoriaMp, unidad: null }, confianza: "media", explicacion: "Mercado Pago identifica la operación como peaje. Falta confirmar la unidad de negocio." };
  if (ctx.ai) {
    const a: EgresoAnswer = ctx.ai.tipo === "agenda" && ctx.ai.ejecucion_id
      ? { tipo: "obligacion", ejecucionId: ctx.ai.ejecucion_id, periodo: mes }
      : { tipo: "gasto", categoria: categoriaSimplificada(ctx.ai.categoria)?.categoria ?? null, unidad: ctx.ai.unidad_negocio ?? null };
    return { answer: a, confianza: "baja", explicacion: `Sugerencia IA: ${ctx.ai.motivo ?? "sin explicación"}. Confirmá antes.` };
  }
  return { answer: null, confianza: "baja", explicacion: "Mercado Pago no aporta datos suficientes para saber qué se pagó. Podés revisar el ID en tu actividad o posponer." };
}

/** Respuesta completa para avanzar: obligación requiere candidato+período; gasto requiere categoría+unidad. */
export function isAnswerComplete(a: EgresoAnswer | null | undefined): boolean {
  if (!a) return false;
  if (a.tipo === "obligacion") return !!a.ejecucionId && !!a.periodo;
  if (a.tipo === "gasto") return !!a.categoria && !!a.unidad;
  return true;
}

/** Aprendizaje solo de sesión: jamás repetir automáticamente devoluciones, transferencias u obligaciones. */
export function learn(session: Record<string, EgresoAnswer>, key: string | null, a: EgresoAnswer): Record<string, EgresoAnswer> {
  if (!key || a.tipo !== "gasto" || !isAnswerComplete(a)) return session;
  return { ...session, [key]: a };
}
