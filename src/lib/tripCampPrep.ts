import { z } from 'zod';
import { assistedRpc } from '@/lib/tripAssistedSale';
import { supabase } from '@/integrations/supabase/client';

/** "Preparar mi camp": every read/write goes through owner-scoped server functions; a request never creates a charge. */
export const JERSEY_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] as const;
export const PELOTONES = [
  { value: 'G1', label: 'G1' }, { value: 'G2', label: 'G2' }, { value: 'G3', label: 'G3' },
  { value: 'G4', label: 'G4' }, { value: 'no_se', label: 'No sé' },
] as const;

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const extraSchema = z.object({
  id: z.string().uuid(), nombre: z.string(), descripcion: z.string().nullable(), categoria: z.string().nullable(),
  kind: z.enum(['servicio', 'transporte', 'noche', 'comida']), meal_slot: z.enum(['almuerzo', 'cena']).nullable(),
  per_date: z.boolean(), fixed_date: dateStr.nullable(), nota: z.string().nullable(),
  state: z.enum(['incluido', 'disponible', 'agotado']), precio: z.number().nullable(), currency: z.string(), max: z.number().int(),
});
const requestSchema = z.object({
  id: z.string().uuid(), addon_id: z.string().uuid(), nombre: z.string(), meal_slot: z.enum(['almuerzo', 'cena']).nullable(),
  service_date: dateStr.nullable(), cantidad: z.number().int(), unit_price: z.number(), currency: z.string(),
  status: z.enum(['solicitada', 'confirmada', 'rechazada', 'cargada']), decision_note: z.string().nullable(),
});
export const campPrepSchema = z.object({
  reservation_id: z.string().uuid(), event_id: z.string().uuid(), editable: z.boolean(),
  extra_night_date: dateStr.nullable(), event_start: dateStr.nullable(), event_end: dateStr.nullable(),
  prep: z.record(z.unknown()), extras: z.array(extraSchema), requests: z.array(requestSchema),
});
export type CampPrep = z.infer<typeof campPrepSchema>;
export type CampExtra = z.infer<typeof extraSchema>;
export type CampRequest = z.infer<typeof requestSchema>;
export type CampPrepFields = {
  jersey?: string; peloton?: string; dieta?: string; alergias?: string; emergencia_nombre?: string; emergencia_telefono?: string;
  bici_transporte_interes?: boolean; habitacion_preferencia?: string; noche_extra_interes?: boolean;
};

/** The server function may not be installed yet: fail closed and say so instead of pretending. */
export function isCampPrepUnavailable(error: unknown) {
  const m = error instanceof Error ? error.message : String(error);
  return /could not find the function|does not exist|PGRST202/i.test(m);
}

/** With the individual private-link token the same engine runs through the guest entry points; the server re-checks the token against the reservation. */
const prepRpc = (name: string, guestName: string, args: Record<string, unknown>, accessToken?: string) =>
  accessToken ? assistedRpc(guestName, { p_token: accessToken, ...args }) : assistedRpc(name, args);
export const getCampPrep = async (reservationId: string, accessToken?: string) =>
  campPrepSchema.parse(await prepRpc('get_my_trip_camp_prep', 'guest_get_trip_camp_prep', { p_reservation_id: reservationId }, accessToken));

/** Only whitelisted, non-empty fields; the extra-night flag only when the camp offers it. */
export function buildCampPrepPayload(fields: CampPrepFields, extraNightOffered: boolean) {
  const out: Record<string, string | boolean> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'noche_extra_interes' && !extraNightOffered) continue;
    if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, 300);
  }
  return out;
}

export const saveCampPrep = async (reservationId: string, payload: Record<string, unknown>, accessToken?: string) =>
  campPrepSchema.parse(await prepRpc('save_my_trip_camp_prep', 'guest_save_trip_camp_prep', { p_reservation_id: reservationId, p_data: payload }, accessToken));

/** The shown price travels back so the server rejects a changed or manipulated price. */
export const requestCampExtra = async (reservationId: string, extra: CampExtra, cantidad: number, serviceDate: string | null, accessToken?: string) =>
  campPrepSchema.parse(await prepRpc('request_my_trip_camp_extra', 'guest_request_trip_camp_extra', {
    p_reservation_id: reservationId, p_addon_id: extra.id, p_cantidad: cantidad, p_expected_price: extra.precio, p_service_date: serviceDate,
  }, accessToken));
export const withdrawCampExtra = async (reservationId: string, requestId: string, accessToken?: string) =>
  campPrepSchema.parse(await prepRpc('withdraw_my_trip_camp_extra', 'guest_withdraw_trip_camp_extra', { p_reservation_id: reservationId, p_request_id: requestId }, accessToken));

const ACTIVE = new Set(['solicitada', 'confirmada', 'cargada']);
export const isActiveRequest = (r: Pick<CampRequest, 'status'>) => ACTIVE.has(r.status);

/** Literal calendar days between two YYYY-MM-DD strings (no timezone drift). */
export function campDates(start: string | null, end: string | null) {
  if (!start || !end || start > end) return [];
  const [y, m, d] = start.split('-').map(Number); const out: string[] = [];
  for (let i = 0; i < 40; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (day > end) break; out.push(day);
  }
  return out;
}
export const formatCampDate = (date: string) => { const [, m, d] = date.split('-'); return `${d}/${m}`; };

/** Dates still free for a per-date meal: one meal per slot and date, whatever the extra (regular, welcome or closing). */
export function mealDatesAvailable(extra: CampExtra, data: Pick<CampPrep, 'event_start' | 'event_end' | 'requests'>) {
  const taken = new Set(data.requests.filter(r => isActiveRequest(r) && r.meal_slot === extra.meal_slot && r.service_date).map(r => r.service_date));
  return campDates(data.event_start, data.event_end).filter(d => !taken.has(d));
}

/** Breakfast wording comes from the trip's own night-extra rule; without one nothing is promised either way. */
export function extraNightHint(extras: Pick<CampExtra, 'kind' | 'nota'>[]) {
  const notes = extras.filter(x => x.kind === 'noche').map(x => x.nota ?? '');
  const breakfast = notes.length === 0 ? '' : notes.every(n => /desayuno incluido/i.test(n)) ? 'con desayuno, ' : notes.every(n => /sin desayuno/i.test(n)) ? 'sin desayuno, ' : '';
  return `consulta sujeta a confirmación, ${breakfast}sin cobro`;
}

/** Whether the holder can still ask for this extra. */
export function canRequestExtra(extra: CampExtra, data: Pick<CampPrep, 'editable' | 'event_start' | 'event_end' | 'requests'>) {
  if (!data.editable || extra.state !== 'disponible' || !extra.precio || extra.precio <= 0) return false;
  if (extra.per_date) return mealDatesAvailable(extra, data).length > 0;
  return !data.requests.some(r => isActiveRequest(r) && r.addon_id === extra.id);
}

export function extraPriceLabel(extra: CampExtra, format: (n: number, c: string) => string) {
  if (extra.state === 'incluido') return 'Incluido en tu paquete';
  if (extra.precio == null || extra.precio <= 0) return 'Precio a confirmar';
  const unit = extra.per_date ? ' por servicio' : extra.kind === 'noche' ? ' por persona y noche' : '';
  return `${format(extra.precio, extra.currency)}${unit}${extra.state === 'agotado' ? ' · sin cupo' : ''}`;
}
export const REQUEST_STATUS_LABEL: Record<CampRequest['status'], string> = {
  solicitada: 'Pedido enviado · administración lo revisa',
  confirmada: 'Disponibilidad confirmada · todavía sin cargo',
  rechazada: 'No disponible',
  cargada: 'Agregado a tu reserva',
};

// ---- Administración -------------------------------------------------------
const adminRequestSchema = requestSchema.extend({ precio_vigente: z.number().nullable() });
export const adminCampSchema = z.object({
  event_id: z.string().uuid(), financial_enabled: z.boolean(),
  participants: z.array(z.object({
    reservation_id: z.string().uuid(), nombre: z.string(), paquete: z.string().nullable(), incluye_gastronomia: z.boolean(),
    status: z.string(), activa: z.boolean(), prep: z.record(z.unknown()), requests: z.array(adminRequestSchema),
  })),
});
export type AdminCamp = z.infer<typeof adminCampSchema>;
export type AdminCampRequest = z.infer<typeof adminRequestSchema>;
export const listCampExtrasAdmin = async (eventId: string) =>
  adminCampSchema.parse(await assistedRpc('admin_list_trip_camp_extras', { p_event_id: eventId }));
/** Confirms availability and the recorded price, or rejects. Never creates a charge. */
export const decideCampExtra = (requestId: string, action: 'confirmar' | 'rechazar', note: string | null, serviceDate: string | null) =>
  assistedRpc('admin_decide_trip_camp_extra', { p_request_id: requestId, p_action: action, p_note: note, p_service_date: serviceDate });
/** Explicit, separate step; the server refuses it while the trip keeps financial confirmation off. */
export const chargeCampExtra = (requestId: string) => assistedRpc('admin_charge_trip_camp_extra', { p_request_id: requestId });
/** A meal without a date (welcome/closing dinner) needs one before administration can confirm it. */
export const needsDateToConfirm = (r: Pick<AdminCampRequest, 'meal_slot' | 'service_date'>) => r.meal_slot !== null && r.service_date === null;
export const priceChanged = (r: Pick<AdminCampRequest, 'unit_price' | 'precio_vigente'>) => r.precio_vigente !== r.unit_price;
/** Literal trip dates, used only to offer valid service dates; the server validates the range again. */
export async function getCampEventDates(eventId: string) {
  const { data, error } = await supabase.from('events').select('date,end_date').eq('id', eventId).maybeSingle();
  if (error) throw new Error(error.message);
  return { start: (data?.date as string | null) ?? null, end: (data?.end_date as string | null) ?? null };
}

// ---- Ficha de la reserva: alta o confirmación + cargo en una única acción auditada (nunca registra un pago) ----
export const tripExtrasSummarySchema = z.object({
  base: z.number().nullable().optional(), extras_total: z.number().default(0), extras_balance: z.number().default(0),
  installments_balance: z.number().default(0), financial_enabled: z.boolean().default(false),
});
export type TripExtrasSummary = z.infer<typeof tripExtrasSummarySchema>;
export const getTripExtrasSummary = async (reservationId: string) =>
  tripExtrasSummarySchema.parse(await assistedRpc('admin_get_trip_extras_summary', { p_reservation_id: reservationId }));
/** Meals need the service date; a night or a service with a fixed date does not. */
export const adminExtraNeedsDate = (x: Pick<CampExtra, 'per_date' | 'meal_slot' | 'fixed_date'>) => x.per_date || (x.meal_slot !== null && x.fixed_date === null);
export const adminExtraMaxQty = (x: Pick<CampExtra, 'per_date' | 'meal_slot' | 'max'>) => (x.per_date || x.meal_slot !== null ? 1 : Math.max(1, x.max));
/** Extras administration may add from the reservation sheet: on sale for this package, priced, not included. */
export const adminAddableExtras = (extras: CampExtra[], requests: Pick<CampRequest, 'addon_id' | 'status'>[] = []) =>
  extras.filter(x => x.state === 'disponible' && !!x.precio && x.precio > 0 && (x.per_date || !requests.some(r => isActiveRequest(r) && r.addon_id === x.id)));
/** Dates the sheet may offer for a dated extra: never a date that already holds an active meal of the same slot. */
export const adminExtraDates = (x: CampExtra, data: Pick<CampPrep, 'event_start' | 'event_end' | 'requests'>) => mealDatesAvailable(x, data);
/** What the sheet can add right now: addable extras, minus dated ones with no free date left. */
export const adminAddableNow = (data: Pick<CampPrep, 'extras' | 'requests' | 'event_start' | 'event_end'>) =>
  adminAddableExtras(data.extras, data.requests).filter(x => !adminExtraNeedsDate(x) || adminExtraDates(x, data).length > 0);
/** Why «Agregar extra» has nothing to offer and how to move on; shown instead of hiding the section. */
export function adminNoExtrasReason(data: Pick<CampPrep, 'extras' | 'requests' | 'event_start' | 'event_end'>) {
  if (!data.extras.length) return 'Este viaje no tiene extras configurados para el paquete de esta reserva. Se cargan en Editar evento → Extras.';
  const g: Record<string, string[]> = { pendiente: [], cargado: [], incluido: [], agotado: [], precio: [], fechas: [] };
  for (const x of data.extras) {
    const mine = data.requests.filter(r => r.addon_id === x.id);
    if (x.state === 'incluido') g.incluido.push(x.nombre);
    else if (x.state === 'agotado') g.agotado.push(x.nombre);
    else if (!x.precio || x.precio <= 0) g.precio.push(x.nombre);
    else if (!x.per_date && mine.some(r => r.status === 'solicitada' || r.status === 'confirmada')) g.pendiente.push(x.nombre);
    else if (!x.per_date && mine.some(r => r.status === 'cargada')) g.cargado.push(x.nombre);
    else g.fechas.push(x.nombre);
  }
  const list = (a: string[]) => a.join(', ');
  return ['No quedan extras para agregar a esta reserva.',
    g.pendiente.length ? `Con pedido pendiente (${list(g.pendiente)}): resolvelo arriba con «Confirmar y sumar al saldo», sin cargarlo de nuevo.` : '',
    g.cargado.length ? `Ya cargados (${list(g.cargado)}). Conservá los cargos existentes para evitar duplicados y respetar los importes acordados.` : '',
    g.incluido.length ? `Incluidos en el paquete (${list(g.incluido)}).` : '',
    g.agotado.length ? `Sin cupo (${list(g.agotado)}).` : '',
    g.precio.length ? `Sin precio definido (${list(g.precio)}): cargalo en Editar evento → Extras.` : '',
    g.fechas.length ? `Sin fechas libres (${list(g.fechas)}): ya hay una comida de ese tipo en cada fecha del camp.` : '',
  ].filter(Boolean).join(' ');
}
/** Reservation extras not already represented by a charged request, so no item shows twice (one row per charged request and extra). */
export type ContractedLine = { id: string; addon_id: string; nombre: string; cantidad: number; subtotal: number; currency: string; notas: string | null };
export function unmatchedContracted(contracted: ContractedLine[], requests: Pick<CampRequest, 'addon_id' | 'status'>[]) {
  const left = new Map<string, number>();
  for (const r of requests) if (r.status === 'cargada') left.set(r.addon_id, (left.get(r.addon_id) ?? 0) + 1);
  return contracted.filter(c => { const n = left.get(c.addon_id) ?? 0; if (n > 0) { left.set(c.addon_id, n - 1); return false; } return true; });
}
/** The shown price and the operator's explicit consent statement travel to the server, which rechecks everything. */
export const addCampExtraAdmin = (reservationId: string, extra: Pick<CampExtra, 'id' | 'precio'>, cantidad: number, serviceDate: string | null, consent: boolean, note: string | null) =>
  assistedRpc('admin_add_trip_camp_extra', { p_reservation_id: reservationId, p_addon_id: extra.id, p_cantidad: cantidad, p_expected_price: extra.precio, p_service_date: serviceDate, p_consent: consent, p_note: note });
export const confirmChargeCampExtra = (requestId: string, serviceDate: string | null) =>
  assistedRpc('admin_confirm_charge_trip_camp_extra', { p_request_id: requestId, p_service_date: serviceDate, p_note: null });
export const removeCampExtraAdmin = (requestId: string, note: string) => assistedRpc('admin_remove_trip_camp_extra', { p_request_id: requestId, p_note: note });
