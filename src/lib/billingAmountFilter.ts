/** Filtro de monto del historial de facturación. El límite inferior es inclusivo y el superior exclusivo. */
export type AmountFilter = "todos" | "menos_700k" | "desde_700k";

export const AMOUNT_FILTER_OPTIONS: { value: AmountFilter; label: string }[] = [
  { value: "todos", label: "Todos los montos" },
  { value: "menos_700k", label: "De $0 a menos de $700.000" },
  { value: "desde_700k", label: "$700.000 o más" },
];

/** Rango numérico que se aplica en la consulta, antes de paginar. */
export function amountRange(filter: AmountFilter): { gte?: number; lt?: number } {
  if (filter === "menos_700k") return { gte: 0, lt: 700000 };
  if (filter === "desde_700k") return { gte: 700000 };
  return {};
}

export function matchesAmount(amount: number, filter: AmountFilter): boolean {
  const { gte, lt } = amountRange(filter);
  return (gte === undefined || amount >= gte) && (lt === undefined || amount < lt);
}
