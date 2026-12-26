// Baja de la escuela aprobada: bloqueo de cobro automático e incidencias de Mercado Pago.
// Lo usan cancel-mp-preapproval, create-mp-preapproval, sync-mp-preapproval y mp-webhook.
// Sin efectos al importarse; el cliente y fetch se inyectan (se prueba con mocks desde src/lib/bajaEscuela.test.ts).

// deno-lint-ignore no-explicit-any
type Db = any;

const MOTIVO_BAJA = /^(Baja del alumno|baja_alumno_auto)/;

export interface SubParaBaja { cancelada_at?: string | null; cancelada_motivo?: string | null }

/**
 * ¿Una baja de la escuela ya aprobada impide activar o reactivar el cobro automático?
 * - baja aprobada y aún con acceso (programada): sí, para cualquier plan del alumno;
 * - plan cancelado por una baja ya efectiva: sí, para ese plan (un alta posterior es un plan nuevo y no se bloquea);
 * - si no se puede leer, se bloquea (falla cerrado).
 */
export async function autocobroBloqueadoPorBaja(
  db: Db, alumnoId: string | null | undefined, sub?: SubParaBaja | null,
): Promise<{ blocked: boolean; reason: "baja_programada" | "plan_dado_de_baja" | "lectura" | null }> {
  if (sub?.cancelada_at && MOTIVO_BAJA.test(sub.cancelada_motivo ?? "")) return { blocked: true, reason: "plan_dado_de_baja" };
  if (!alumnoId) return { blocked: true, reason: "lectura" };
  try {
    const { data, error } = await db.from("bajas_solicitudes").select("id").eq("alumno_id", alumnoId).eq("estado", "programada").limit(1);
    if (error) return { blocked: true, reason: "lectura" };
    return (data ?? []).length > 0 ? { blocked: true, reason: "baja_programada" } : { blocked: false, reason: null };
  } catch (_) {
    return { blocked: true, reason: "lectura" };
  }
}

export type CancelOutcome = { confirmed: true } | { confirmed: false; reason: string };

/**
 * Cancela una autorización en Mercado Pago y solo da éxito con confirmación real (estado "cancelled").
 * Un intento de cancelación y, si no confirma, una única lectura del estado. Nunca lanza.
 */
export async function cancelPreapprovalAtMp(
  preapprovalId: string, token: string, fetchImpl: typeof fetch = fetch, timeoutMs = 10_000,
): Promise<CancelOutcome> {
  const url = `https://api.mercadopago.com/preapproval/${encodeURIComponent(preapprovalId)}`;
  const call = async (init: RequestInit): Promise<{ ok: boolean; status?: string; reason: string }> => {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs);
    try {
      const res = await fetchImpl(url, { ...init, signal: ctrl.signal });
      const data = await res.json().catch(() => null);
      const status = typeof data?.status === "string" ? data.status : undefined;
      return { ok: res.ok, status, reason: res.ok ? `estado_${status ?? "desconocido"}` : `http_${res.status}` };
    } catch (e) {
      const name = (e as Error)?.name;
      return { ok: false, reason: timedOut || name === "TimeoutError" || name === "AbortError" ? "timeout" : "red" };
    } finally {
      clearTimeout(timer);
    }
  };
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const put = await call({ method: "PUT", headers, body: JSON.stringify({ status: "cancelled" }) });
  if (put.ok && put.status === "cancelled") return { confirmed: true };
  // Sin confirmación: puede que ya estuviera cancelada. Se lee una vez; no se reintenta la cancelación.
  const get = await call({ method: "GET", headers });
  if (get.ok && get.status === "cancelled") return { confirmed: true };
  return { confirmed: false, reason: put.reason };
}

export const incidenciaMpKey = (preapprovalId: string) => `mp_cancelacion_pendiente:${preapprovalId}`;

/**
 * Deja una tarea visible para administración (una sola por autorización; si estaba cerrada se reabre).
 * motivo: por qué no hay confirmación (sin datos sensibles). Devuelve false si no se pudo registrar.
 */
export async function registrarIncidenciaMp(db: Db, input: {
  preapprovalId: string; suscripcionId?: string | null; alumnoId?: string | null; motivo: string; cobroPosterior?: boolean;
}): Promise<boolean> {
  try {
    let quien = "";
    if (input.alumnoId) {
      const { data: a } = await db.from("alumnos").select("nombre, apellido").eq("id", input.alumnoId).maybeSingle();
      quien = [a?.nombre, a?.apellido].filter(Boolean).join(" ");
    }
    const key = incidenciaMpKey(input.preapprovalId);
    const { error } = await db.from("tareas").upsert({
      tipo: "automatica", origen: "mp_cancelacion_pendiente", rol_destino: "admin", prioridad: "alta",
      titulo: `Mercado Pago: débito automático sin cancelar${quien ? ` — ${quien}` : ""}`,
      descripcion: (input.cobroPosterior
        ? "Mercado Pago informó una autorización o un cobro después de una baja aprobada. Revisá si corresponde devolverlo. "
        : "No se pudo confirmar que Mercado Pago canceló la autorización de cobro. ")
        + "En la app la renovación y el cobro automático ya están detenidos. Cancelá la autorización desde Mercado Pago (Suscripciones); "
        + "esta tarea se cierra sola cuando Mercado Pago confirma la cancelación.",
      entidad_tipo: "suscripcion", entidad_id: input.suscripcionId ?? null, dedupe_key: key,
      metadata: { alumno_id: input.alumnoId ?? null, preapproval_id: input.preapprovalId, motivo: input.motivo },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true });
    if (error) return false;
    await db.from("tareas").update({ estado: "pendiente", cerrada_at: null, nota_cierre: null }).eq("dedupe_key", key).eq("estado", "hecha");
    return true;
  } catch (_) {
    return false;
  }
}

/** Mercado Pago confirmó la cancelación: se cierra la tarea abierta, si la había. */
export async function cerrarIncidenciaMp(db: Db, preapprovalId: string): Promise<void> {
  try {
    await db.from("tareas")
      .update({ estado: "hecha", cerrada_at: new Date().toISOString(), nota_cierre: "Mercado Pago confirmó la cancelación" })
      .eq("dedupe_key", incidenciaMpKey(preapprovalId)).in("estado", ["pendiente", "en_curso", "pospuesta"]);
  } catch (_) { /* no bloquea */ }
}
