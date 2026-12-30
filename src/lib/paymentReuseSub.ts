/**
 * Helpers para reutilizar una suscripción existente al pagar desde "Mis pagos"
 * en vez de generar una sub nueva (que termina creando un período fantasma,
 * como el caso Natalia: pagó junio pendiente → se generó un mes de julio).
 *
 * Flujo:
 *   - Mis pagos guarda el id de la cuota elegida, incluso si es futura.
 *   - Los tres medios de pago deben respetar esa selección y su período.
 */

import { supabase } from "@/integrations/supabase/client";
import { getPendingSubscriptionQuote } from "@/lib/pendingSubscriptionQuote";
import { businessToday } from "@/lib/businessTime";
import { calendarMonthPeriod } from "@/lib/subscriptionPeriod";

export const REUSE_SUB_KEY = "alumno_pay_existing_sub_id";

/**
 * Marca como "vencida" cualquier sub del alumno con estado='activa' pero
 * fecha_fin ya pasada (caso típico: el cron aún no corrió). Se llama antes
 * de crear una sub nueva para evitar que el trigger de duplicado bloquee.
 * Nunca lanza; si falla, deja seguir el flujo — el error real lo verá el INSERT.
 */
export async function expireStaleSubs(alumnoId: string, planId?: string): Promise<void> {
  try {
    await supabase.rpc("expire_stale_subscriptions_for_alumno" as any, {
      p_alumno_id: alumnoId,
      p_plan_id: planId ?? null,
    });
  } catch (e) {
    console.warn("[expireStaleSubs] failed (non-fatal)", e);
  }
}




/** ¿El período empieza después del mes calendario en curso? */
export function isFuturePeriod(fechaInicio: string | null | undefined, today: string): boolean {
  return !!fechaInicio && fechaInicio.substring(0, 7) > today.substring(0, 7);
}

export function getReuseSubId(): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(REUSE_SUB_KEY);
}

export function setReuseSubId(id: string) {
  localStorage.setItem(REUSE_SUB_KEY, id);
}

export function clearReuseSubId() {
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(REUSE_SUB_KEY);
  }
}

interface ReuseUpdate {
  estado: "pendiente" | "pendiente_verificacion";
  fecha_inicio?: string;
  descuento_id?: string | null;
  precio_base?: number;
  precio_final?: number;
  metodo_pago?: string | null;
  origen_registro?: string | null;
  notas?: string | null;
}

/**
 * Solo devolvemos null si no se eligió una cuota y no hay una para reutilizar.
 * Un error o una selección inconsistente deben interrumpir el pago: los callers
 * interpretan un null como permiso para insertar.
 */
export async function tryReuseExistingSubscription(
  alumnoId: string,
  planId: string,
  update: ReuseUpdate,
): Promise<{ id: string } | null> {
  const selectedId = getReuseSubId();
  if (!update.fecha_inicio) {
    if (selectedId) throw new Error("No se pudo verificar el período elegido. Volvé a Mis pagos.");
    return null;
  }

  // La RPC comprueba el titular y el plan. Cuando hay id explícito no filtra
  // por fecha: contrastarla con el período presentado antes de modificar nada.
  const quote = await getPendingSubscriptionQuote(alumnoId, planId, selectedId, update.fecha_inicio);
  if (getReuseSubId() !== selectedId) throw new Error("Cambió la cuota elegida. Volvé a Mis pagos.");
  if (!quote && !selectedId) return null;
  if (!quote || (selectedId && quote.id !== selectedId) || quote.plan_id !== planId ||
      quote.fecha_inicio !== update.fecha_inicio || quote.precio_final !== update.precio_final) {
    throw new Error("La cuota, el período o el importe cambiaron. Volvé a Mis pagos.");
  }
  const existingId = quote.id;

  const { data, error } = await supabase.rpc("reuse_pending_subscription" as any, {
    p_sub_id: existingId,
    p_alumno_id: alumnoId,
    p_plan_id: planId,
    p_estado: update.estado,
    p_descuento_id: update.descuento_id ?? null,
    p_precio_base: update.precio_base ?? null,
    p_precio_final: update.precio_final ?? null,
    p_metodo_pago: update.metodo_pago ?? null,
    p_origen_registro: update.origen_registro ?? null,
    p_notas: update.notas ?? null,
  });

  if (error) throw new Error(error.message);
  if (data !== existingId) throw new Error("No se pudo confirmar la cuota seleccionada. Volvé a Mis pagos.");
  return { id: existingId };
}

/**
 * Solo una mensualidad confirmada puede reemplazar la renovación automática
 * impaga de la misma actividad y del mismo mes en curso. El checkout puede
 * llegar acá antes de que el proveedor confirme el pago.
 */
export async function closeOrphanPendingSubs(
  alumnoId: string,
  paidPlanId: string,
  paidSubId?: string,
): Promise<void> {
  if (!paidSubId) return;
  try {
    const { fechaInicio, fechaFin } = calendarMonthPeriod(businessToday());
    const { data: paid, error: readError } = await supabase
      .from("suscripciones")
      .select("estado, mp_status, pago_confirmado_at, planes!inner(categoria, tipo, tipo_consumo, frecuencia, es_programa_cerrado)")
      .eq("id", paidSubId)
      .eq("alumno_id", alumnoId)
      .eq("plan_id", paidPlanId)
      .eq("fecha_inicio", fechaInicio)
      .eq("fecha_fin", fechaFin)
      .is("cancelada_at", null)
      .maybeSingle();
    if (readError || !paid || paid.estado !== "activa" || (!paid.pago_confirmado_at && paid.mp_status !== "approved")) return;
    const plan = paid.planes;
    if (!plan || (plan.categoria !== "grupal" && plan.categoria !== "pista") ||
        plan.tipo !== "suscripcion" || plan.tipo_consumo !== "mensual" || plan.frecuencia === "unico" || plan.es_programa_cerrado) return;

    const { data: orphans, error } = await supabase
      .from("suscripciones")
      .select("id, plan_id, updated_at, planes!inner(categoria, tipo, tipo_consumo, frecuencia, es_programa_cerrado)")
      .eq("alumno_id", alumnoId)
      .eq("fecha_inicio", fechaInicio)
      .eq("fecha_fin", fechaFin)
      .eq("estado", "pendiente")
      .eq("origen_registro", "renovacion_pendiente")
      .is("cancelada_at", null)
      .is("pago_confirmado_at", null)
      .is("mp_payment_id", null)
      .is("mp_preference_id", null)
      .is("mp_preapproval_id", null)
      .eq("auto_cobro_activo", false)
      .neq("plan_id", paidPlanId)
      .eq("planes.categoria", plan.categoria)
      .eq("planes.tipo", "suscripcion")
      .eq("planes.tipo_consumo", "mensual")
      .eq("planes.es_programa_cerrado", false)
      .neq("planes.frecuencia", "unico");
    if (error || !orphans || orphans.length !== 1) return;
    const orphan = orphans[0];

    // Un aporte parcial puede existir sin referencia de Mercado Pago.
    const { data: balances, error: balanceError } = await supabase.rpc("alumno_mensualidades_pendientes", { p_alumno_id: alumnoId });
    if (balanceError || !balances) return;
    const row = balances.find((r) => r.suscripcion_id === orphan.id);
    if (!row || row.saldo <= 0 || row.saldo !== row.importe) return;

    await supabase
      .from("suscripciones")
      .update({
        estado: "cancelada",
        cancelada_at: new Date().toISOString(),
        cancelada_motivo: "Reemplazada por pago de otro plan",
        auto_renovacion: false,
      })
      .eq("id", orphan.id)
      .eq("alumno_id", alumnoId)
      .eq("plan_id", orphan.plan_id)
      .eq("fecha_inicio", fechaInicio)
      .eq("fecha_fin", fechaFin)
      .eq("estado", "pendiente")
      .eq("updated_at", orphan.updated_at)
      .is("cancelada_at", null)
      .is("pago_confirmado_at", null)
      .is("mp_payment_id", null);
  } catch (e) {
    console.warn("[closeOrphanPendingSubs] failed (non-fatal)", e);
  }
}
