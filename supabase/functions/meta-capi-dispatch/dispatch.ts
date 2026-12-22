// Despacho de la cola interna hacia la API de conversiones de Meta. Sin acceso directo a red ni base:
// todo entra por dependencias, así las pruebas nunca tocan la cola real ni llaman a Meta.
import { META_DELIVERY_WINDOW_MS, buildCapiEvent, buildCapiProbe, type AdConversionRow } from "../_shared/trip-ad-measurement.ts";

export interface QueueRow extends AdConversionRow { id: string; capi_attempts: number }
export interface CapiQueue {
  /** Filas retenidas con consentimiento, posteriores al encendido y sin toma vigente. */
  candidates(sinceIso: string, limit: number): Promise<QueueRow[]>;
  /** Toma atómica: una sola ejecución concurrente la obtiene. Devuelve la fila vigente o null. */
  claim(row: QueueRow): Promise<QueueRow | null>;
  /** Revalida permiso, reserva y seña inmediatamente antes del envío. */
  stillGranted(id: string): Promise<boolean>;
  sent(id: string): Promise<void>;
  skipped(id: string): Promise<void>;
  failed(id: string, attempts: number, code: string): Promise<void>;
}
export interface SendResult { received: boolean; code: string; fatal?: boolean }
export type CapiSend = (event: Record<string, unknown>, testCode?: string) => Promise<SendResult>;

export const MAX_ATTEMPTS = 5;

export async function dispatchCapi(deps: { queue: CapiQueue; send: CapiSend; startAt: string; testCode?: string | null; now?: Date; probeId?: string }) {
  const now = deps.now ?? new Date();
  // Modo validación: un único evento sintético con código de prueba. La cola real ni se lee.
  if (deps.testCode) {
    const r = await deps.send(buildCapiProbe(deps.probeId ?? crypto.randomUUID(), now), deps.testCode);
    return { mode: "validacion" as const, received: r.received, code: r.code, sent: 0, skipped: 0, failed: 0 };
  }
  let sent = 0, skipped = 0, failed = 0;
  const since = new Date(Math.max(Date.parse(deps.startAt), now.getTime() - META_DELIVERY_WINDOW_MS)).toISOString();
  for (const candidate of await deps.queue.candidates(since, 25)) {
    if (candidate.capi_attempts >= MAX_ATTEMPTS) continue;
    const row = await deps.queue.claim(candidate);
    if (!row) continue; // otra ejecución la tomó, o dejó de estar retenida/consentida
    const event = buildCapiEvent(row, now, deps.startAt);
    if (!event) { await deps.queue.skipped(row.id); skipped++; continue; }
    let valid: boolean;
    try {
      valid = await deps.queue.stillGranted(row.id);
    } catch {
      // Un error de lectura no equivale a una anulación. No consumir la tanda con el mismo error.
      await deps.queue.failed(row.id, row.capi_attempts, "verificacion");
      failed++;
      break;
    }
    if (!valid) { await deps.queue.skipped(row.id); skipped++; continue; }
    let r: SendResult;
    try { r = await deps.send(event); } catch { r = { received: false, code: "red" }; }
    if (r.received) { await deps.queue.sent(row.id); sent++; continue; }
    await deps.queue.failed(row.id, row.capi_attempts, r.code);
    failed++;
    if (r.fatal) break; // credencial o píxel rechazados: no insistir con el resto
  }
  return { mode: "real" as const, sent, skipped, failed };
}
