/** Decide si tocar una tarjeta grupal debe bloquearse (y si ofrecer el mes siguiente).
 * Nunca permite dos grupales en el mismo período; una cuota pendiente del período
 * vigente se conserva y solo se ofrece elegir explícitamente el período siguiente. */
export interface ActiveGrupal { planId: string; estado?: string; fechaFin?: string | null }
export type GrupalBlock = { kind: "other_grupal" | "same_plan"; offerNextPeriod: boolean } | null;

export function resolveGrupalBlock(p: {
  planId: string; categoria?: string | null; active: ActiveGrupal | null;
  isEarlyRenewal: boolean; isUpgradeFlow: boolean; hasReuseSub: boolean;
}): GrupalBlock {
  if (p.categoria !== "grupal" || !p.active || p.isEarlyRenewal) return null;
  const offerNextPeriod = ["pendiente", "pago_pendiente"].includes(p.active.estado ?? "") && !!p.active.fechaFin;
  if (p.active.planId !== p.planId) return { kind: "other_grupal", offerNextPeriod };
  if (p.isUpgradeFlow || p.hasReuseSub) return null;
  return { kind: "same_plan", offerNextPeriod };
}
