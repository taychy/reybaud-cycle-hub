import { z } from 'zod';
import { assistedRpc } from '@/lib/tripAssistedSale';

/** "Preparar mi camp": every read/write goes through owner-scoped RPCs (sql/pending/trip_camp_prep.sql). */
export const JERSEY_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] as const;
export const PELOTONES = [
  { value: 'G1', label: 'G1' }, { value: 'G2', label: 'G2' }, { value: 'G3', label: 'G3' },
  { value: 'G4', label: 'G4' }, { value: 'no_se', label: 'No sé' },
] as const;

const extraSchema = z.object({
  id: z.string().uuid(), nombre: z.string(), descripcion: z.string().nullable(), categoria: z.string().nullable(),
  state: z.enum(['incluido', 'disponible', 'agotado', 'a_cotizar']), precio: z.number().nullable(), currency: z.string(),
  max: z.number().int(), contratado: z.number(),
});
const requestSchema = z.object({ kind: z.enum(['priced', 'interest']), cantidad: z.number().int(), precio: z.number().nullable().optional(), currency: z.string().optional() });
export const campPrepSchema = z.object({
  reservation_id: z.string().uuid(), event_id: z.string().uuid(), editable: z.boolean(),
  extra_night_date: z.string().nullable(),
  prep: z.record(z.unknown()), requests: z.record(requestSchema), extras: z.array(extraSchema),
});
export type CampPrep = z.infer<typeof campPrepSchema>;
export type CampExtra = z.infer<typeof extraSchema>;
export type CampPrepFields = {
  jersey?: string; peloton?: string; dieta?: string; alergias?: string; emergencia_nombre?: string; emergencia_telefono?: string;
  bici_transporte_interes?: boolean; habitacion_preferencia?: string; noche_extra_interes?: boolean;
};

/** The server function may not be installed yet: fail closed and say so instead of pretending. */
export function isCampPrepUnavailable(error: unknown) {
  const m = error instanceof Error ? error.message : String(error);
  return /could not find the function|does not exist|PGRST202/i.test(m);
}

export const getCampPrep = async (reservationId: string) =>
  campPrepSchema.parse(await assistedRpc('get_my_trip_camp_prep', { p_reservation_id: reservationId }));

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

export const saveCampPrep = async (reservationId: string, payload: Record<string, unknown>) =>
  campPrepSchema.parse(await assistedRpc('save_my_trip_camp_prep', { p_reservation_id: reservationId, p_data: payload }));

/** The shown price travels back so the server rejects a changed or manipulated price. */
export const setCampExtra = async (reservationId: string, extra: CampExtra, cantidad: number) =>
  campPrepSchema.parse(await assistedRpc('set_my_trip_camp_extra', {
    p_reservation_id: reservationId, p_addon_id: extra.id, p_cantidad: cantidad,
    p_expected_price: extra.state === 'disponible' ? extra.precio : null,
  }));

export function extraPriceLabel(extra: CampExtra, format: (n: number, c: string) => string) {
  if (extra.state === 'incluido') return 'Incluido en tu paquete';
  if (extra.state === 'agotado') return 'Sin cupo';
  if (extra.state === 'a_cotizar' || extra.precio == null || extra.precio <= 0) return 'A cotizar';
  return format(extra.precio, extra.currency);
}
