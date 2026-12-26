// Permiso de un solo uso de la tarea programada. Lo genera el propio cron (solo se guarda su hash,
// con vencimiento corto) y acá se consume de forma atómica con la clave de servicio.
// Nunca se registra ni se devuelve el valor recibido.
export const CRON_JOB_NAME = "monthly-plan-changes-reminder";
export const CRON_TICKET_HEADER = "x-cron-ticket";

export async function hashTicket(token: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * true solo si el permiso existe, es de este job, no venció y no fue usado: una única sentencia UPDATE
 * (la base valida vencimiento y uso previo con su propio reloj). Cualquier error o duda devuelve false.
 */
export async function consumeCronTicket(admin: any, token: string | null | undefined): Promise<boolean> {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  try {
    const { data, error } = await admin
      .from("cron_run_tickets")
      .update({ consumed_at: new Date().toISOString() })
      .eq("job", CRON_JOB_NAME)
      .eq("token_hash", await hashTicket(token))
      .is("consumed_at", null)
      .select("id");
    return !error && Array.isArray(data) && data.length === 1;
  } catch (_) {
    return false;
  }
}
