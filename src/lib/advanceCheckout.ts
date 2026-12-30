import { supabase } from "@/integrations/supabase/client";
import { getPendingSubscriptionQuote } from "./pendingSubscriptionQuote";
import { buildUpcomingMonths, type UpcomingRow, type UpcomingSub } from "./proximosMeses";
import { todayAR } from "./scheduledTariff";
import { monthKey } from "./subscriptionPeriod";
import { getEffectiveSubStatus } from "./subscriptionStatus";

// El estado de navegación pertenece a esta pestaña. Nunca se usa para autorizar
// cargos: al confirmar se vuelve a leer la cuenta del alumno autenticado.
export type AdvanceSelection = Pick<UpcomingRow, "key" | "planId" | "fechaInicio" | "fechaFin" | "subId" | "sourceSubId"> & { alumnoId: string };
export function advanceState(alumnoId: string, row: UpcomingRow) {
  const { key, planId, fechaInicio, fechaFin, subId, sourceSubId } = row;
  return { advance: { alumnoId, key, planId, fechaInicio, fechaFin, subId, sourceSubId } };
}

export const ADVANCE_CHANGED = "Cambió la información de este mes. Volvé a Mis planes y pagos y revisá la cuota antes de pagar.";

export async function recheckAdvance(
  selected: AdvanceSelection, alumnoId: string, planId: string,
  period: { fechaInicio: string; fechaFin: string }, amount: number,
) {
  const today = todayAR();
  const months = monthKey(selected.fechaInicio) - monthKey(today);
  if (months < 1 || !Number.isFinite(months) || selected.alumnoId !== alumnoId ||
    selected.planId !== planId || selected.fechaInicio !== period.fechaInicio ||
    selected.fechaFin !== period.fechaFin || !Number.isFinite(amount)) return false;

  const [subs, balances, bajas, quote] = await Promise.all([
    supabase.from("suscripciones")
      .select("id,plan_id,estado,fecha_inicio,fecha_fin,cancelada_at,precio_base,precio_final,auto_cobro_activo,mp_preapproval_id,mp_preapproval_status,planes(nombre,categoria,tipo,tipo_consumo,frecuencia,moneda)")
      .eq("alumno_id", alumnoId).is("cancelada_at", null),
    supabase.rpc("alumno_mensualidades_pendientes", {p_alumno_id: alumnoId}),
    supabase.from("bajas_solicitudes").select("efectiva_desde").eq("alumno_id", alumnoId).eq("estado","programada"),
    getPendingSubscriptionQuote(alumnoId, planId, selected.subId, selected.fechaInicio),
  ]);
  if (subs.error || !subs.data || balances.error || !Array.isArray(balances.data) || bajas.error ||
    bajas.data?.some(b => !b.efectiva_desde || b.efectiva_desde <= selected.fechaFin)) return false;
  const records: UpcomingSub[] = subs.data.map(s => ({
    ...s, plan: s.planes, effective: getEffectiveSubStatus(s),
    autoCharge: Boolean(s.mp_preapproval_id && (s.auto_cobro_activo || (s.mp_preapproval_status && !["cancelled", "paused", "rejected"].includes(s.mp_preapproval_status)))),
  }));
  // El plazo del selector no puede exceder el último mes registrado + un mes.
  const until = records.reduce((max,s) => s.fecha_fin ? Math.max(max,monthKey(s.fecha_fin)) : max, monthKey(today));
  if (monthKey(selected.fechaInicio) > until + 1) return false;
  const row = buildUpcomingMonths({subs:records, pendientes:balances.data, today, months})
    .find(r => r.key === selected.key);
  if (!row || row.action.type !== "pay" || row.planId !== planId || row.subId !== selected.subId ||
      row.sourceSubId !== selected.sourceSubId || row.fechaInicio !== selected.fechaInicio || row.fechaFin !== selected.fechaFin) return false;
  if (!selected.subId) return quote === null;
  return quote?.id === selected.subId && quote.plan_id === planId && quote.fecha_inicio === selected.fechaInicio &&
    quote.fecha_fin === selected.fechaFin && quote.precio_final === amount && row.amount === amount;
}
