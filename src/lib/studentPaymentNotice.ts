/**
 * Aviso de pago en el inicio del alumno.
 *
 * Regla: el cartel y las acciones de pago solo aparecen si existe una
 * mensualidad cobrable real. Se apoya en la fuente canónica de estados
 * (`getEffectiveSubStatus`) y en el importe contractual (`subscriptionAmount`).
 * No decide acceso: eso sigue en `getAccessPermissions`.
 */
import {
  getEffectiveSubStatus,
  type AccessPermissions,
  type EffectiveSubStatus,
  type SubStatusInput,
} from "./subscriptionStatus";
import { subscriptionAmount } from "./subscriptionAmount";

export type NoticeSub = SubStatusInput & {
  precio_final?: number | null;
  precio_base?: number | null;
  planes?: { precio?: number | null } | null;
};

/** Estados efectivos que representan una mensualidad todavía por cobrar. */
const CHARGEABLE_STATUSES: EffectiveSubStatus[] = ["pendiente", "vencida", "pago_pendiente", "acceso_pausado"];

/** Mensualidad con obligación de pago real: impaga, no cancelada e importe mayor a cero. */
export function isChargeableMonthly(sub: NoticeSub): boolean {
  if (sub.cancelada_at || sub.estado === "cancelada") return false;
  if (!CHARGEABLE_STATUSES.includes(getEffectiveSubStatus(sub))) return false;
  return subscriptionAmount(sub, sub.planes?.precio) > 0;
}

export function hasChargeableMonthly(subs: NoticeSub[]): boolean {
  return subs.some(isChargeableMonthly);
}

export interface ScholarshipRow {
  activo?: boolean | null;
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
  descuentos?: {
    activo?: boolean | null;
    tipo?: string | null;
    valor?: number | string | null;
    vigencia_desde?: string | null;
    vigencia_hasta?: string | null;
  } | null;
}

/** ¿Hay una beca total (100%) asignada y vigente en la fecha dada (YYYY-MM-DD)? */
export function hasFullScholarship(rows: ScholarshipRow[] | null | undefined, today: string): boolean {
  const inRange = (from?: string | null, to?: string | null) =>
    (!from || from.substring(0, 10) <= today) && (!to || to.substring(0, 10) >= today);
  return (rows || []).some((r) => {
    const d = r.descuentos;
    if (!r.activo || !d || d.activo === false) return false;
    if ((d.tipo || "porcentaje") !== "porcentaje" || Number(d.valor) < 100) return false;
    return inRange(r.fecha_inicio, r.fecha_fin) && inRange(d.vigencia_desde, d.vigencia_hasta);
  });
}

export type HomeNoticeKind = "pago" | "sin_plan" | "beca";

export interface HomePaymentNotice {
  kind: HomeNoticeKind;
  tone: "warning" | "error" | "info";
  title: string;
  message: string;
}

export function getHomePaymentNotice(input: {
  perms: AccessPermissions;
  subs: NoticeSub[];
  fullScholarship: boolean;
  esStaff: boolean;
}): HomePaymentNotice | null {
  const { perms, subs, fullScholarship, esStaff } = input;
  if (!perms.bannerMessage) return null;

  if (hasChargeableMonthly(subs)) {
    if (esStaff) {
      return {
        kind: "pago",
        tone: "warning",
        title: "Pago pendiente",
        message: "Tu ficha de alumno/a tiene una mensualidad pendiente. Por tu rol de staff, tu acceso no se restringe.",
      };
    }
    return {
      kind: "pago",
      tone: perms.bannerType === "error" ? "error" : "warning",
      title: perms.status === "acceso_pausado" ? "Acceso pausado por pago pendiente" : "Pago pendiente",
      message: perms.bannerMessage,
    };
  }

  // Sin mensualidad cobrable: nunca se ofrece pagar.
  if (esStaff) return null;
  if (fullScholarship) {
    if (perms.canMarkTraining) return null;
    return {
      kind: "beca",
      tone: "info",
      title: "Beca vigente",
      message: "No registrás pagos pendientes. Si no podés acceder a alguna sección, escribile a Administración para que active tu plan del período.",
    };
  }
  const sinPlan = ["sin_plan", "cancelada", "vencida", "finalizada"].includes(perms.status);
  return {
    kind: "sin_plan",
    tone: "warning",
    title: "Sin plan activo",
    message: sinPlan
      ? perms.bannerMessage
      : "Tu plan ya no está vigente. Elegí un plan para volver a entrenar y reservar actividades.",
  };
}
