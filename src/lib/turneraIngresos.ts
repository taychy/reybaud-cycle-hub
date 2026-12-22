// Seguimiento de ingresos (AdminTurnera · Ingresos): solo lectura. Espejo de las reglas de
// sql/pending/admin_turnera_ingresos_report.sql; mantener ambos iguales.
export type Origen = "encuesta" | "whatsapp" | "sin_atribuir";
export const ORIGENES: Origen[] = ["encuesta", "whatsapp", "sin_atribuir"];
export const ORIGEN_LABEL: Record<Origen, string> = { encuesta: "Encuesta de ingreso", whatsapp: "WhatsApp", sin_atribuir: "Sin atribuir" };

/** Origen según el utm_source exacto del enlace guardado en la reserva. */
export function origenOf(link: string | null | undefined): Origen {
  const q = String(link ?? "").split("#")[0].split("?")[1] ?? "";
  const src = (new URLSearchParams(q).get("utm_source") ?? "").trim().toLowerCase();
  return src === "encuesta" || src === "whatsapp" ? src : "sin_atribuir";
}

/** Canal de Instagram dentro de Encuesta (utm_content del enlace de evaluatoria). Reservas previas o sin etiqueta: null. */
export type IgCanal = "ig_bio" | "ig_story" | "ig_dm";
export const IG_CANALES: IgCanal[] = ["ig_bio", "ig_story", "ig_dm"];
export const IG_CANAL_LABEL: Record<IgCanal, string> = { ig_bio: "Bio", ig_story: "Historias", ig_dm: "Mensajes" };
export const asIgCanal = (v: unknown): IgCanal | null => (IG_CANALES.includes(v as IgCanal) ? (v as IgCanal) : null);
/** Solo es canal si el origen es Encuesta: es un subconjunto, nunca un origen aparte. */
export function canalOf(link: string | null | undefined): IgCanal | null {
  if (origenOf(link) !== "encuesta") return null;
  const q = String(link ?? "").split("#")[0].split("?")[1] ?? "";
  return asIgCanal((new URLSearchParams(q).get("utm_content") ?? "").trim().toLowerCase());
}

export type EstadoGrupo = "reservada" | "realizada" | "cancelada" | "ausente" | "otro";
export const ESTADOS: EstadoGrupo[] = ["reservada", "realizada", "cancelada", "ausente", "otro"];
export const ESTADO_LABEL: Record<EstadoGrupo, string> = { reservada: "Reservadas", realizada: "Realizadas", cancelada: "Canceladas", ausente: "Ausentes", otro: "Otro estado" };
/** Una reserva no es una clase realizada, y una cancelación no es ninguna de las dos. */
export function estadoGrupo(estado: string | null | undefined): EstadoGrupo {
  const e = String(estado ?? "");
  if (e === "realizada") return "realizada";
  if (e === "reservada" || e === "programada") return "reservada";
  if (e.startsWith("cancelada")) return "cancelada";
  if (e.startsWith("ausente")) return "ausente";
  return "otro";
}

export type Resumen = Record<Origen, Record<EstadoGrupo, number> & { total: number }>;
export function summarize(rows: { origen: Origen; estado_operativo: string | null }[]): Resumen {
  const zero = () => ({ reservada: 0, realizada: 0, cancelada: 0, ausente: 0, otro: 0, total: 0 });
  const out: Resumen = { encuesta: zero(), whatsapp: zero(), sin_atribuir: zero() };
  for (const r of rows) { out[r.origen][estadoGrupo(r.estado_operativo)]++; out[r.origen].total++; }
  return out;
}

export type ResumenInstagram = Record<IgCanal, Record<EstadoGrupo, number> & { total: number }>;
/** Desglose de Encuesta por canal de Instagram. Son filas ya contadas en Encuesta: no se suman al total. */
export function summarizeInstagram(rows: { origen: Origen; canal?: string | null; estado_operativo: string | null }[]): ResumenInstagram {
  const zero = () => ({ reservada: 0, realizada: 0, cancelada: 0, ausente: 0, otro: 0, total: 0 });
  const out: ResumenInstagram = { ig_bio: zero(), ig_story: zero(), ig_dm: zero() };
  for (const r of rows) {
    const c = r.origen === "encuesta" ? asIgCanal(r.canal) : null;
    if (c) { out[c][estadoGrupo(r.estado_operativo)]++; out[c].total++; }
  }
  return out;
}

export type Vinculo = "explicito" | "sugerido" | "revisar" | "sin_vinculo";
export const VINCULO_LABEL: Record<Vinculo, string> = { explicito: "Vinculada", sugerido: "Sugerida", revisar: "Revisar", sin_vinculo: "Sin ficha" };
/**
 * Vínculo reserva ↔ ficha (solo fichas no fusionadas). Explícito si la reserva ya apunta a una ficha vigente;
 * sugerido solo si email y teléfono normalizado coinciden cada uno con una única ficha y es la misma; cualquier duda, revisar.
 */
export function decideVinculo(i: { explicitId: string | null; explicitVigente: boolean; emailIds: string[]; phoneIds: string[] }): { tipo: Vinculo; alumnoId: string | null } {
  if (i.explicitId) return i.explicitVigente ? { tipo: "explicito", alumnoId: i.explicitId } : { tipo: "revisar", alumnoId: null };
  if (i.emailIds.length === 1 && i.phoneIds.length === 1 && i.emailIds[0] === i.phoneIds[0]) return { tipo: "sugerido", alumnoId: i.emailIds[0] };
  return { tipo: i.emailIds.length + i.phoneIds.length > 0 ? "revisar" : "sin_vinculo", alumnoId: null };
}

/** Plan previo vs. primer registro de plan posterior, por created_at (fecha_inicio puede ser retroactiva). No atribuye la venta. */
export function planSignal<T extends { created_at: string }>(reservaCreatedAt: string, subs: T[]): { previo: boolean; primerPosterior: T | null } {
  const t = Date.parse(reservaCreatedAt);
  const sorted = [...subs].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return { previo: sorted.some((s) => Date.parse(s.created_at) < t), primerPosterior: sorted.find((s) => Date.parse(s.created_at) >= t) ?? null };
}

/** La función todavía no está instalada en la base (PostgREST PGRST202 / Postgres 42883). */
export function isMissingRpc(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === "PGRST202" || error.code === "42883" || /could not find the function|does not exist/i.test(error.message ?? ""));
}

export interface IngresoEvaluatoria { id: string; fecha: string; nombre: string | null; estado_operativo: string | null; origen: Origen; canal?: IgCanal | null; vinculo: Vinculo; plan_previo: boolean; primer_plan_posterior: { plan: string; tipo: string; fecha: string } | null }
export interface IngresoPreinscripto { id: string; fecha: string; nombre: string | null; estado: string | null; vinculo: Vinculo; plan_a_revisar: boolean }
export interface IngresosReport { evaluatorias: IngresoEvaluatoria[]; preinscriptos: IngresoPreinscripto[] }
