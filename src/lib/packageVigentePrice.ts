import { resolveActivePrice, type PriceStage } from "./priceStages";

/** Admin summary only: amount and stage name currently in force for a package; without stages it is the base price. */
export function packageVigentePrice(basePrecio: number, baseCurrency: string, stages: PriceStage[] | undefined, now: Date = new Date()) {
  const r = resolveActivePrice(basePrecio, baseCurrency, stages, now);
  return { precio: r.precio, currency: r.currency, stageName: r.activeStage?.nombre ?? null };
}
