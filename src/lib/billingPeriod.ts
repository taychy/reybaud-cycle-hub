/**
 * Período global de Facturación. Los días son de Argentina (UTC-3, sin horario de verano):
 * inicio inclusivo a las 00:00 del primer día y fin exclusivo a las 00:00 del día siguiente al último.
 * Las fechas se arman partiendo el texto, nunca con `new Date("YYYY-MM-DD")`.
 */
export type BillingPeriodMode = "actual" | "anterior" | "mes" | "rango";
export const BILLING_PERIOD_MAX_DAYS = 90;
const AR_OFFSET_HOURS = 3;
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export interface BillingPeriod {
  mode: BillingPeriodMode;
  /** Primer y último día, inclusivos (YYYY-MM-DD). */
  from: string;
  to: string;
  /** Límites para consultar: >= startIso y < endIso. */
  startIso: string;
  endIso: string;
  label: string;
  key: string;
}

const pad = (n: number, size = 2) => String(n).padStart(size, "0");
const fmt = (y: number, m: number, d: number) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

function parseDay(value: string | null | undefined): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return [y, m, d];
}
const dayNumber = ([y, m, d]: [number, number, number]) => Date.UTC(y, m - 1, d) / 86400000;
const startOfArDay = ([y, m, d]: [number, number, number], addDays = 0) =>
  new Date(Date.UTC(y, m - 1, d + addDays, AR_OFFSET_HOURS)).toISOString();
const human = (day: string) => day.split("-").reverse().join("/");

/** Día calendario de Argentina para un instante dado. */
export function argentinaToday(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() - AR_OFFSET_HOURS * 3600000);
  return fmt(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

function build(mode: BillingPeriodMode, from: string, to: string, label: string): BillingPeriod {
  return {
    mode, from, to, label,
    startIso: startOfArDay(parseDay(from)!),
    endIso: startOfArDay(parseDay(to)!, 1),
    key: `${mode}:${from}:${to}`,
  };
}

/** Mes calendario completo; `month` es YYYY-MM. */
export function monthPeriod(month: string, mode: BillingPeriodMode = "mes"): BillingPeriod | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? "");
  if (!match) return null;
  const [y, m] = [Number(match[1]), Number(match[2])];
  if (m < 1 || m > 12 || y < 2000 || y > 2100) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return build(mode, fmt(y, m, 1), fmt(y, m, last), `${MONTHS[m - 1]} ${y}`);
}

export function currentMonth(now: Date = new Date()): string {
  return argentinaToday(now).slice(0, 7);
}
export function previousMonth(now: Date = new Date()): string {
  const [y, m] = currentMonth(now).split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${pad(y, 4)}-${pad(m - 1)}`;
}

/** Rango personalizado: ambas fechas válidas, desde ≤ hasta y como máximo 90 días contando ambos extremos. */
export function customPeriod(from: string, to: string): { period: BillingPeriod } | { error: string } {
  const a = parseDay(from), b = parseDay(to);
  if (!a || !b) return { error: "Completá las dos fechas del período." };
  const days = dayNumber(b) - dayNumber(a) + 1;
  if (days < 1) return { error: "La fecha «desde» no puede ser posterior a «hasta»." };
  if (days > BILLING_PERIOD_MAX_DAYS) return { error: `El período puede abarcar hasta ${BILLING_PERIOD_MAX_DAYS} días; elegiste ${days}.` };
  return { period: build("rango", from, to, from === to ? human(from) : `${human(from)} al ${human(to)}`) };
}

/** Lee el período de la URL; cualquier valor inválido vuelve al mes actual. */
export function readBillingPeriod(params: URLSearchParams, now: Date = new Date()): BillingPeriod {
  const mode = params.get("periodo");
  if (mode === "anterior") return monthPeriod(previousMonth(now), "anterior")!;
  if (mode === "mes") { const p = monthPeriod(params.get("mes") ?? ""); if (p) return p; }
  if (mode === "rango") { const r = customPeriod(params.get("desde") ?? "", params.get("hasta") ?? ""); if ("period" in r) return r.period; }
  return monthPeriod(currentMonth(now), "actual")!;
}

/** Escribe el período en la URL conservando el resto de los filtros. */
export function writeBillingPeriod(params: URLSearchParams, period: BillingPeriod): URLSearchParams {
  const next = new URLSearchParams(params);
  ["periodo", "mes", "desde", "hasta"].forEach((k) => next.delete(k));
  if (period.mode === "anterior") next.set("periodo", "anterior");
  if (period.mode === "mes") { next.set("periodo", "mes"); next.set("mes", period.from.slice(0, 7)); }
  if (period.mode === "rango") { next.set("periodo", "rango"); next.set("desde", period.from); next.set("hasta", period.to); }
  return next;
}

/** ¿El instante cae dentro del período? Espejo de los límites de consulta. */
export function inBillingPeriod(instant: string | null | undefined, period: BillingPeriod): boolean {
  if (!instant) return false;
  const t = new Date(instant).getTime();
  return t >= new Date(period.startIso).getTime() && t < new Date(period.endIso).getTime();
}

/** Emitidas: fecha de emisión dentro del período o, si falta, fecha de creación. Para `.or()`. */
export function emittedPeriodFilter(period: BillingPeriod): string {
  const { startIso: s, endIso: e } = period;
  return `and(fecha_emision.gte.${s},fecha_emision.lt.${e}),and(fecha_emision.is.null,created_at.gte.${s},created_at.lt.${e})`;
}
export function emittedInPeriod(row: { fecha_emision?: string | null; created_at?: string | null }, period: BillingPeriod): boolean {
  return inBillingPeriod(row.fecha_emision ?? row.created_at, period);
}

/**
 * Búsqueda por N° de factura: `131`, `00000131` o `00001-00000131`.
 * Sin punto de venta busca ese número exacto en cualquier punto de venta.
 */
export function parseInvoiceNumberSearch(term: string): { pos: string | null; numero: string } | null {
  const clean = term.trim();
  let match = /^(\d{1,8})$/.exec(clean);
  if (match) return { pos: null, numero: pad(Number(match[1]), 8) };
  match = /^(\d{1,5})\s*-\s*(\d{1,8})$/.exec(clean);
  if (match) return { pos: pad(Number(match[1]), 5), numero: pad(Number(match[2]), 8) };
  return null;
}
/** Patrón para `.like("numero_comprobante", …)`; sin comodín cuando se indica el punto de venta. */
export function invoiceNumberPattern(search: { pos: string | null; numero: string }): string {
  return search.pos ? `${search.pos}-${search.numero}` : `%-${search.numero}`;
}
export function matchesInvoiceNumber(stored: string | null | undefined, term: string): boolean {
  const search = parseInvoiceNumberSearch(term);
  if (!search || !stored) return false;
  return search.pos ? stored === `${search.pos}-${search.numero}` : stored.endsWith(`-${search.numero}`);
}
