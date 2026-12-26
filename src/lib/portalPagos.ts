/**
 * Reglas del circuito mail mensual → portal del alumno (Mis planes y pagos) y de la oferta del catálogo.
 * Módulo puro. La deuda viene siempre del RPC `alumno_mensualidades_pendientes` (saldo canónico):
 * acá nunca se infiere deuda por el estado de una suscripción.
 */
import { isCatalogSellable, isFormationProgram, type CatalogPlanLike } from "./programCatalogVisibility";
import { isInternalCatalogPlan, priceUnit } from "./scheduledTariff";

export const INSTITUTIONAL_WHATSAPP_URL = "https://wa.me/5491140312299";

// ---------------------------------------------------------------- Enlaces del mail

export const PORTAL_ACTIONS = ["gestionar", "cambiar-plan", "pausa", "baja", "pagar"] as const;
export type PortalAction = (typeof PORTAL_ACTIONS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lee ?action y ?sub de forma segura: solo acciones conocidas y un identificador con forma válida. */
export function parsePortalAction(search: string): { action: PortalAction | null; subId: string | null } {
  const params = new URLSearchParams(search);
  const raw = params.get("action");
  const action = (PORTAL_ACTIONS as readonly string[]).includes(raw ?? "") ? (raw as PortalAction) : null;
  const sub = params.get("sub");
  return { action, subId: action === "pagar" && sub && UUID.test(sub) ? sub : null };
}

export type PortalStep =
  | { kind: "open-change-plan" }
  | { kind: "open-baja" }
  | { kind: "go-pausa" }
  | { kind: "show-options" }
  | { kind: "show-pending" }
  | { kind: "notice"; title: string; body: string; offerPlans: boolean }
  | { kind: "none" };

export interface PortalContext {
  /** Tiene un plan vigente que se puede gestionar. */
  hasManageablePlan: boolean;
  /** Ese plan vigente es una pausa. */
  onPausa: boolean;
  /** Cantidad de mensualidades pendientes recientes (saldo real). */
  pendingCount: number;
}

/** Qué hace el portal con cada enlace del mail. Ninguna acción modifica datos: solo abre o explica. */
export function resolvePortalAction(action: PortalAction | null, ctx: PortalContext): PortalStep {
  switch (action) {
    case "baja":
      return { kind: "open-baja" };
    case "pagar":
      return { kind: "show-pending" };
    case "gestionar":
      return ctx.hasManageablePlan ? { kind: "show-options" } : { kind: "none" };
    case "cambiar-plan":
      if (ctx.hasManageablePlan && !ctx.onPausa) return { kind: "open-change-plan" };
      if (ctx.onPausa) {
        return { kind: "notice", title: "Estás en pausa", body: "Mientras dure la pausa no hay un plan para cambiar. Cuando quieras volver, elegís tu plan y antes de pagar ves precio y período.", offerPlans: true };
      }
      return { kind: "notice", title: "No tenés un plan vigente para cambiar", body: "Podés elegir un plan nuevo: antes de pagar vas a ver el precio y el período. No se aplica ningún cambio automático.", offerPlans: true };
    case "pausa":
      if (ctx.onPausa) return { kind: "notice", title: "Ya estás en pausa", body: "Tu pausa sigue vigente. Cuando quieras volver, elegís tu plan desde acá.", offerPlans: true };
      if (ctx.hasManageablePlan) return { kind: "go-pausa" };
      return { kind: "notice", title: "No hay un plan para pausar", body: "La pausa se toma sobre un plan vigente y hoy no tenés uno. Si querés volver a entrenar, elegí un plan; si necesitás otra cosa, escribinos.", offerPlans: true };
    default:
      return { kind: "none" };
  }
}

// ---------------------------------------------------------------- Estado de pagos

export interface PendienteMensualidad {
  suscripcion_id: string;
  plan_id: string | null;
  plan_nombre: string | null;
  periodo_inicio: string | null;
  periodo_fin: string | null;
  importe: number | null;
  saldo: number;
  moneda: string | null;
  estado: string | null;
  es_historica: boolean;
}

export type PaymentStanding = "pendiente" | "sin_plan" | "bonificado" | "al_dia" | "desconocido";

export interface StandingInput {
  /** null = no se pudo consultar: no se afirma nada. */
  pendientes: PendienteMensualidad[] | null;
  activePlans: { precio: number }[];
}

export function splitPendientes(rows: PendienteMensualidad[] | null) {
  const valid = (rows ?? []).filter((r) => Number(r.saldo) > 0.01);
  return { recientes: valid.filter((r) => !r.es_historica), historicas: valid.filter((r) => r.es_historica) };
}

export function paymentStanding({ pendientes, activePlans }: StandingInput): PaymentStanding {
  if (pendientes === null) return "desconocido";
  if (splitPendientes(pendientes).recientes.length > 0) return "pendiente";
  if (activePlans.length === 0) return "sin_plan";
  if (activePlans.every((p) => Number(p.precio) <= 0)) return "bonificado";
  return "al_dia";
}

const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dmy = (iso: string) => { const [y, m, d] = iso.substring(0, 10).split("-"); return `${d}/${m}/${y.slice(-2)}`; };

/** "noviembre 2026" si es un mes calendario completo; si no, el rango. Sin Date sobre el texto: no hay deriva horaria. */
export function formatPeriodo(inicio: string | null, fin: string | null): string {
  if (inicio && fin) {
    const [y1, m1, d1] = inicio.substring(0, 10).split("-").map(Number);
    const [y2, m2, d2] = fin.substring(0, 10).split("-").map(Number);
    const lastDay = new Date(Date.UTC(y1, m1, 0)).getUTCDate();
    if (y1 === y2 && m1 === m2 && d1 === 1 && d2 === lastDay) return `${MONTHS_ES[m1 - 1]} ${y1}`;
    return `${dmy(inicio)} al ${dmy(fin)}`;
  }
  return fin ? `hasta el ${dmy(fin)}` : "período sin fecha";
}

export function vencimientoLabel(fin: string | null, today: string): string | null {
  if (!fin) return null;
  return fin.substring(0, 10) < today ? `Venció el ${dmy(fin)}` : `Vence el ${dmy(fin)}`;
}

// ---------------------------------------------------------------- Catálogo

export interface OfferPlan extends CatalogPlanLike {
  id: string;
  nombre: string;
  categoria?: string | null;
}

export interface OwnContract { plan_id: string; estado: string; cancelada_at?: string | null }

const OPEN_STATES = ["activa", "pendiente", "pendiente_verificacion", "vencida"];

/** Planes con un contrato propio todavía abierto (no cancelado ni finalizado). */
export function openPlanIds(subs: OwnContract[]): Set<string> {
  return new Set(subs.filter((s) => !s.cancelada_at && OPEN_STATES.includes(s.estado)).map((s) => s.plan_id));
}

/**
 * ¿Se le ofrece este plan al alumno en el catálogo?
 *  - Pausa: siempre (se inicia eligiéndola acá).
 *  - Planes de prueba y programas cuya inscripción no está abierta: solo a quien tiene un contrato
 *    propio todavía abierto (para gestionar su pendiente). El historial queda en Mis planes y pagos.
 *  - Planes ocultos: solo a quien ya los contrató (renovación).
 */
export function isOfferedToStudent(
  plan: OfferPlan,
  own: { everPlanIds: ReadonlySet<string>; openPlanIds: ReadonlySet<string> },
  day?: string,
): boolean {
  if (plan.categoria === "pausa") return true;
  if (isInternalCatalogPlan(plan)) return own.openPlanIds.has(plan.id);
  if (isFormationProgram(plan) && !isCatalogSellable(plan, day)) return own.openPlanIds.has(plan.id);
  if (plan.visibilidad && plan.visibilidad !== "visible") return own.everPlanIds.has(plan.id);
  return true;
}

/** Unidad del precio en la tarjeta: los programas no llevan unidad; las clases sueltas no son "/mes". */
export function catalogPriceUnit(plan: { tipo?: string | null; frecuencia?: string | null; tipo_consumo?: string | null }): string | null {
  if (plan.tipo === "programa" || plan.frecuencia === "unico") return null;
  return priceUnit(plan);
}

export type InstallmentNote =
  | { kind: "cuotas"; cantidad: number; valor: number }
  | { kind: "bonificado" }
  | { kind: "a_confirmar"; cantidad: number }
  | null;

/**
 * Texto de cuotas coherente con el precio final. El valor de cuota del plan es sin descuento:
 * con beca 100 % no hay nada que pagar; con descuento parcial no se muestra un valor que no aplica.
 */
export function installmentNote(
  plan: { tipo?: string | null; cuotas_cantidad?: number | null; cuota_valor?: number | null },
  price: { base: number; final: number },
): InstallmentNote {
  if (price.final <= 0 && price.base > 0) return { kind: "bonificado" };
  if (plan.tipo !== "programa" || !plan.cuotas_cantidad || !plan.cuota_valor) return null;
  if (price.final < price.base) return { kind: "a_confirmar", cantidad: plan.cuotas_cantidad };
  return { kind: "cuotas", cantidad: plan.cuotas_cantidad, valor: plan.cuota_valor };
}

/** Qué mantiene y qué no un plan reducido (pausa), según los accesos cargados en el plan. */
export function accessSummary(plan: {
  acceso_whatsapp?: boolean | null; acceso_entrenamientos?: boolean | null;
}): { mantiene: string[]; noIncluye: string[] } {
  const items: [boolean | null | undefined, string][] = [
    [plan.acceso_whatsapp, "grupos de WhatsApp y tu lugar en la escuela"],
    [plan.acceso_entrenamientos, "entrenamientos y clases"],
  ];
  return {
    mantiene: items.filter(([v]) => v === true).map(([, t]) => t),
    noIncluye: items.filter(([v]) => v === false).map(([, t]) => t),
  };
}
