/**
 * «Próximos meses» de Mis planes y pagos: mensualidades desde el mes calendario siguiente (hora de Argentina).
 * Módulo puro: nunca escribe. Una fila es una cuota que ya existe (importe real) o una proyección en memoria
 * (importe estimado) que recién se genera cuando el alumno confirma el pago en el checkout.
 *  - Continuidad: el plan de la última cuota de esa actividad que empieza en ese mes o antes; así un cambio
 *    ya programado manda para su mes y los siguientes.
 *  - Una cuota a la vez y en orden: si hay un pago en verificación, se espera la confirmación.
 *  - No pisa pausas, bajas, cobros automáticos ni períodos ya pagos o en verificación.
 */
import { PAUSA_COVER_ESTADOS } from "../../supabase/functions/renew-monthly-subscriptions/pausa-cover";
import { debtPayment, formatPeriodo, realPendientes, type DebtPayMotivo, type PendienteMensualidad } from "./portalPagos";
import { calendarMonthPeriod, monthKey, nextCalendarMonthPeriod } from "./subscriptionPeriod";

export const UPCOMING_STEP = 3;

export interface UpcomingSub {
  id: string;
  plan_id: string;
  /** Estado efectivo que muestra el portal. */
  effective: string;
  cancelada_at?: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  precio_base: number | null;
  precio_final: number | null;
  /** Débito automático real y activo. */
  autoCharge: boolean;
  plan: { nombre: string; categoria?: string | null; moneda?: string | null; tipo?: string | null; tipo_consumo?: string | null; frecuencia?: string | null } | null;
}

export type UpcomingEstado = "pagado" | "en_verificacion" | "pendiente" | "a_generar" | "automatico" | "pausa";

export type UpcomingAction =
  | { type: "pay" }
  | { type: "anterior"; label: string }
  | { type: "coordinar"; motivo: DebtPayMotivo }
  | { type: "none" };

export interface UpcomingRow {
  key: string;
  activity: string;
  fechaInicio: string;
  fechaFin: string;
  periodo: string;
  planId: string;
  planNombre: string;
  moneda: string;
  /** Cuota que ya existe (se paga sobre ese mismo id) o proyección sin cargo creado. */
  kind: "existente" | "proyectado";
  subId: string | null;
  /** Cuota vigente de la que sale la continuidad (solo proyecciones). */
  sourceSubId: string | null;
  amount: number | null;
  amountKind: "real" | "estimado";
  estado: UpcomingEstado;
  action: UpcomingAction;
}

const PAYABLE = ["pendiente", "pago_pendiente", "acceso_pausado"];
const LIVE = ["activa", "pendiente_verificacion", ...PAYABLE];
const isPause = (s: UpcomingSub) =>
  !s.cancelada_at && s.plan?.categoria === "pausa" && !!s.fecha_inicio && !!s.fecha_fin && PAUSA_COVER_ESTADOS.includes(s.effective);
const day = (s: string | null | undefined) => (s ?? "").substring(0, 10);

const isMensualidad = (s: UpcomingSub) =>
  (s.plan?.tipo ?? "suscripcion") === "suscripcion" && (s.plan?.tipo_consumo ?? "mensual") === "mensual" &&
  (s.plan?.frecuencia ?? "mensual") !== "unico" && s.plan?.categoria !== "pausa";

/** Actividades que no conviven consigo mismas comparten fila; el resto se separa por plan. */
export function activityKey(s: { plan_id: string; plan?: { categoria?: string | null } | null }): string {
  const c = s.plan?.categoria;
  return c === "grupal" || c === "pista" ? c : `plan:${s.plan_id}`;
}

/** Meses a mostrar: los pedidos o los necesarios para llegar a la última cuota futura que ya existe. */
export function upcomingMonthsNeeded(subs: UpcomingSub[], today: string, requested: number): number {
  const base = monthKey(today);
  const last = subs
    .filter((s) => isPause(s) || (!s.cancelada_at && LIVE.includes(s.effective) && isMensualidad(s) && s.fecha_inicio))
    .reduce((m, s) => Math.max(m, monthKey(day(s.fecha_inicio)) - base), 0);
  return Math.max(requested, last);
}

export function buildUpcomingMonths(input: {
  subs: UpcomingSub[];
  /** null = no se pudo consultar el saldo: no se habilita ningún pago. */
  pendientes: PendienteMensualidad[] | null;
  today: string;
  months: number;
  /** Tarifa de lista del plan para el período; undefined = todavía sin dato. */
  tarifa?: (planId: string, fechaInicio: string) => number | null | undefined;
  /** Primer día sin escuela por una baja ya aprobada (YYYY-MM-DD). */
  bajaDesde?: string | null;
}): UpcomingRow[] {
  const { subs, pendientes, today, months, tarifa, bajaDesde } = input;
  const live = subs.filter((s) => !s.cancelada_at && LIVE.includes(s.effective) && s.fecha_inicio && s.fecha_fin);
  const pausas = subs.filter(isPause);
  const mens = live.filter(isMensualidad);
  const pend = realPendientes(pendientes);
  const planActivity = new Map(subs.map((s) => [s.plan_id, activityKey(s)]));

  const periods: { fechaInicio: string; fechaFin: string }[] = [];
  let cursor = calendarMonthPeriod(today);
  for (let i = 0; i < months; i++) { cursor = nextCalendarMonthPeriod(cursor.fechaFin); periods.push(cursor); }

  const activities = [...new Set(mens.filter((s) => day(s.fecha_fin) >= today).map(activityKey))];
  // Una sola fila por pausa, incluso si hay más de una actividad o ya terminó el plan anterior.
  const pauseOwner = activities.includes("grupal") ? "grupal" : [...activities].sort()[0] ?? "pausa";
  if (!activities.length && pausas.length) activities.push(pauseOwner);
  const rows: UpcomingRow[] = [];

  for (const activity of activities) {
    const own = mens.filter((s) => activityKey(s) === activity);
    // Una renovación o un cambio de plan puede no traer el débito de la cuota anterior.
    const automatic = own.filter((s) => s.autoCharge && day(s.fecha_fin) >= today);
    // Lo anterior sin pagar (saldo real ya exigible o cuota del mes en curso) se paga primero.
    const prevDebt = pend
      .filter((r) => r.plan_id && planActivity.get(r.plan_id) === activity && day(r.periodo_inicio) <= today)
      .sort((a, b) => day(a.periodo_inicio).localeCompare(day(b.periodo_inicio)))[0];
    const currentUnpaid = own.find((s) => PAYABLE.includes(s.effective) && day(s.fecha_inicio) <= today && day(s.fecha_fin) >= today);
    let blocker: UpcomingAction | null = null;
    if (pendientes === null) blocker = { type: "coordinar", motivo: "incierta" };
    else if (own.some((s) => s.effective === "pendiente_verificacion" && day(s.fecha_inicio) <= today)) {
      blocker = { type: "none" };
    } else if (prevDebt) blocker = { type: "anterior", label: formatPeriodo(prevDebt.periodo_inicio, prevDebt.periodo_fin) };
    else if (currentUnpaid) blocker = { type: "anterior", label: formatPeriodo(currentUnpaid.fecha_inicio, currentUnpaid.fecha_fin) };

    for (const p of periods) {
      if (bajaDesde && p.fechaInicio >= day(bajaDesde)) break;
      const overlaps = (s: UpcomingSub) => day(s.fecha_inicio) <= p.fechaFin && day(s.fecha_fin) >= p.fechaInicio;
      const rank = (s: UpcomingSub) => (s.effective === "activa" ? 0 : s.effective === "pendiente_verificacion" ? 1 : 2);
      const covering = pausas.filter(overlaps);
      const pause = covering[0];
      // La pausa se evalúa antes de cualquier cuota grupal. Nunca genera una proyección propia.
      const existing = pause ?? own.filter(overlaps).sort((a, b) => rank(a) - rank(b) || day(a.fecha_inicio).localeCompare(day(b.fecha_inicio)))[0];
      const autoCharge = automatic.some((s) => day(s.fecha_inicio) <= p.fechaFin) || !!pause?.autoCharge;
      const periodo = formatPeriodo(p.fechaInicio, p.fechaFin);
      const base = { key: `${activity}|${p.fechaInicio}`, activity, fechaInicio: p.fechaInicio, fechaFin: p.fechaFin, periodo };

      if (pause && activity !== pauseOwner) {
        if (PAYABLE.includes(pause.effective) || pause.effective === "pendiente_verificacion") blocker ??= { type: "none" };
        continue;
      }

      if (existing) {
        const common = {
          ...base, planId: existing.plan_id, planNombre: existing.plan?.nombre || "Mensualidad", moneda: existing.plan?.moneda || "ARS",
          kind: "existente" as const, subId: existing.id, sourceSubId: null, amountKind: "real" as const,
        };
        if (pause && !PAYABLE.includes(pause.effective) && pause.effective !== "pendiente_verificacion") {
          rows.push({ ...common, amount: null, estado: "pausa", action: { type: "none" } });
          continue;
        }
        if (!PAYABLE.includes(existing.effective)) {
          if (existing.effective === "pendiente_verificacion") blocker ??= { type: "none" };
          rows.push({ ...common, amount: existing.precio_final ?? existing.precio_base, estado: existing.effective === "activa" ? "pagado" : "en_verificacion", action: { type: "none" } });
          continue;
        }
        const row = pendientes === null ? null : pend.find((r) => r.suscripcion_id === existing.id);
        const amount = row ? Number(row.saldo) : existing.precio_final ?? existing.precio_base;
        if (autoCharge) {
          if (pause) blocker ??= { type: "none" };
          rows.push({ ...common, amount, estado: "automatico", action: { type: "none" } });
          continue;
        }
        let action: UpcomingAction;
        if (pause && (covering.length !== 1 || mens.some(overlaps) || day(pause.fecha_inicio) !== p.fechaInicio ||
          day(pause.fecha_fin) !== p.fechaFin || live.some((s) => s.autoCharge && day(s.fecha_fin) >= today))) {
          action = { type: "coordinar", motivo: "incierta" };
        } else if (blocker) action = blocker;
        else {
          const gate = debtPayment({
            row, today, allowFuture: true, quoted: existing.precio_final ?? existing.precio_base,
            sub: { id: existing.id, cancelada_at: existing.cancelada_at, fecha_inicio: existing.fecha_inicio, fecha_fin: existing.fecha_fin, effective: existing.effective },
          });
          action = gate.mode === "checkout" ? { type: "pay" } : { type: "coordinar", motivo: gate.motivo };
        }
        rows.push({ ...common, amount, estado: "pendiente", action });
        blocker ??= { type: "anterior", label: periodo };
        continue;
      }

      const src = own.filter((s) => day(s.fecha_inicio) <= p.fechaInicio).sort((a, b) => day(b.fecha_inicio).localeCompare(day(a.fecha_inicio)))[0];
      if (!src) continue;
      const lista = tarifa?.(src.plan_id, p.fechaInicio);
      const b = Number(src.precio_base), f = Number(src.precio_final);
      const ratio = src.precio_base != null && src.precio_final != null && b > 0 && f < b ? f / b : 1;
      const listPrice = lista === undefined ? null : lista ?? src.precio_base;
      const amount = listPrice == null ? null : Math.round(Number(listPrice) * ratio);
      const proj = {
        ...base, planId: src.plan_id, planNombre: src.plan?.nombre || "Mensualidad", moneda: src.plan?.moneda || "ARS",
        kind: "proyectado" as const, subId: null, sourceSubId: src.id, amount, amountKind: "estimado" as const,
      };
      if (autoCharge) { rows.push({ ...proj, estado: "automatico", action: { type: "none" } }); continue; }
      rows.push({ ...proj, estado: "a_generar", action: blocker ?? { type: "pay" } });
      blocker ??= { type: "anterior", label: periodo };
    }
  }
  return rows.sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio) || a.planNombre.localeCompare(b.planNombre));
}

export const UPCOMING_ESTADO_LABEL: Record<UpcomingEstado, string> = {
  pagado: "Pagado",
  en_verificacion: "Pago en verificación",
  pendiente: "Pendiente de pago",
  a_generar: "Proyección",
  automatico: "Cobro automático",
  pausa: "En pausa",
};
