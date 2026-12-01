/**
 * Visibilidad comercial de programas de formación en catálogos y contratación NUEVA.
 * Fail closed: un programa solo se ofrece durante su ventana real de inscripción
 * (resolveCommercialPhase === "inscripcion"), activo, visible y con landing pública si aplica.
 * Planes que no son programas de formación (mensualidades, asesorías, pausa) no se ven afectados.
 * No altera historial: suscripciones, cuotas y pagos existentes se gestionan por otras vistas.
 */
import { resolveCommercialPhase, type ProgramDatesLike } from "./programCommercialPhase";
import { todayISO } from "./programEnrollment";

export interface CatalogPlanLike extends ProgramDatesLike {
  nombre?: string | null;
  tipo?: string | null;
  activo?: boolean | null;
  visibilidad?: string | null;
  es_programa_cerrado?: boolean | null;
  landing_public?: boolean | null;
}

const FORMATION_NAME = /programa\s+de\s+formaci[oó]n/i;

/** Programa de formación, incluido el formato legado (tipo distinto de 'programa'). */
export function isFormationProgram(p: CatalogPlanLike): boolean {
  return p.tipo === "programa" || p.es_programa_cerrado === true || FORMATION_NAME.test(p.nombre ?? "");
}

export function isProgramOnSale(p: CatalogPlanLike, day: string = todayISO()): boolean {
  if (p.activo !== true) return false;
  if (p.visibilidad && p.visibilidad !== "visible") return false;
  // es_programa_cerrado = cursada con fechas fijas (cohorte), NO cierre comercial.
  if (p.landing_public === false) return false;
  const hasInscripcion = !!(p.fecha_inicio_inscripcion || p.fecha_fin_inscripcion || p.fecha_cierre_inscripcion);
  if (!hasInscripcion) return false;
  return resolveCommercialPhase(p, day) === "inscripcion";
}

/** true si el plan puede ofrecerse a contratación nueva desde un catálogo. */
export function isCatalogSellable(p: CatalogPlanLike, day: string = todayISO()): boolean {
  if (!isFormationProgram(p)) return true;
  return isProgramOnSale(p, day);
}
