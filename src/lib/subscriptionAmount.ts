/** Importe contractual de una mensualidad existente: snapshot de la suscripción
 * (precio_final > precio_base); el catálogo solo como último recurso. */
export function subscriptionAmount(
  sub: { precio_final?: number | null; precio_base?: number | null } | null | undefined,
  catalogPrice?: number | null,
): number {
  const v = sub?.precio_final ?? sub?.precio_base ?? catalogPrice ?? 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** "Alinear" nunca aplica sobre una mensualidad ya cobrada o con pago MP aprobado. */
export function isSubscriptionPriceLocked(sub: { estado?: string | null; mp_status?: string | null }): boolean {
  if (sub.mp_status === "approved") return true;
  return ["activa", "finalizada", "pausada", "vacaciones"].includes(String(sub.estado ?? ""));
}
