import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';

export const assistedPersonSchema = z.object({ firstName: z.string().trim().min(2).max(50), lastName: z.string().trim().min(2).max(50), email: z.string().trim().email().max(150) });
export const assistedOfferSchema = z.object({ ok: z.literal(true), price: z.number().positive(), package: z.string(), currency: z.literal('ARS'), validity_hours: z.number().int().positive(), automatic_payment_enabled: z.literal(false), stage_id: z.string().nullish(), stage_nombre: z.string().nullish(), offer_id: z.string().min(1).optional(), terms: z.object({ version: z.string().min(1), title: z.string(), text: z.string().min(200) }) });
/** Short name of the active price stage as configured in administration ("Etapa 2 — Precio actualizado" → "Etapa 2"). */
export const assistedStageLabel = (name: string | null | undefined) => name?.split(/\s+[—–-]\s+/)[0].trim() || null;
/** Legal version plus the offer the visitor saw; the server stores only the legal version and asks to reconfirm if the offer changed. */
export const assistedTermsToken = (offer: Pick<AssistedOffer, 'terms' | 'offer_id'>) => offer.offer_id ? `${offer.terms.version}@oferta:${offer.offer_id}` : offer.terms.version;
export const assistedReceiptSchema = z.object({ ok: z.literal(true), booking_id: z.string().uuid(), event_id: z.string().uuid(), reference: z.string(), expires_at: z.string(), validated: z.boolean(), automatic_payment_enabled: z.literal(false), mp_enabled: z.boolean().optional(), transfer: z.object({ alias: z.string(), cbu: z.string(), titular: z.string() }).nullable(), reservations: z.array(z.object({ id: z.string().uuid(), name: z.string(), package: z.string(), total: z.number(), paid: z.number(), balance: z.number(), due_now: z.number().nullable().transform(v => v ?? 0), status: z.string(), confirmed_at: z.string().nullable(), next_installment: z.number().int().nullable().optional(), base: z.number().nullable().optional(), extras_total: z.number().optional(), extras_balance: z.number().optional(), extras: z.array(z.object({ name: z.string(), quantity: z.number(), subtotal: z.number() })).optional(), installments: z.array(z.object({ label: z.string(), amount: z.number(), paid: z.number(), due_date: z.string().nullable() })) })) });
export type AssistedReceipt = z.infer<typeof assistedReceiptSchema>;
export type AssistedOffer = z.infer<typeof assistedOfferSchema>;
export type AssistedPerson = z.infer<typeof assistedPersonSchema>;

/** Existing verified owners stay in their reservation; only new visitors enter checkout. */
export function shouldOpenAssistedCheckout(verifiedOwnReservationId: string | null | undefined) {
  return !verifiedOwnReservationId;
}

export function newAssistedAccess(): {id: string; secret: string} {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return { id: crypto.randomUUID(), secret: Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('') };
}
export function readAssistedAccess(search: string, hash: string) {
  const id = new URLSearchParams(search).get('reserva');
  const secret = hash.slice(1);
  return id && z.string().uuid().safeParse(id).success && /^[a-f0-9]{64}$/i.test(secret) ? { id, secret } : null;
}
/** The server stores 'infinity' when the booking has no 48-hour expiry. */
export const assistedNoExpiry = (expiresAt: string) => expiresAt === 'infinity';
export function assistedState(receipt: AssistedReceipt) {
  if (receipt.reservations.every(r => r.status === 'cancelada')) return 'cancelada';
  if (receipt.reservations.every(r => r.confirmed_at !== null && r.paid > 0 && r.status === 'confirmada')) return 'confirmada';
  return 'pendiente_seña';
}
export function assistedSplit(amount: number, count: number) {
  const cents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || cents <= 0 || !Number.isInteger(count) || count < 1) throw new Error('Importe o personas inválidos');
  const base = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? cents - base * (count - 1) : base) / 100);
}
/** All mutation authority is in the server RPC; the browser never marks payments paid. */
export async function assistedRpc(name: string, args: Record<string, unknown>) {
  const client = supabase as unknown as { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}
/** Administrative presentation only; mutations recheck eligibility under server locks. */
export function assistedAdminState(receipt: Pick<AssistedReceipt, 'expires_at' | 'validated'> & { reservations?: Pick<AssistedReceipt['reservations'][number], 'status' | 'paid' | 'confirmed_at'>[] }, now = Date.now()) {
  const active = (receipt.reservations ?? []).filter(r => r.status !== 'cancelada' && r.status !== 'rechazada');
  if (!active.length) return 'cancelada';
  if (active.every(r => r.status === 'confirmada' && r.confirmed_at !== null && r.paid > 0)) return 'confirmada';
  // Trips on the standard circuit have no expiry and no prior validation step.
  if (assistedNoExpiry(receipt.expires_at)) return 'pendiente_seña';
  const expiry = Date.parse(receipt.expires_at);
  if (!Number.isFinite(expiry) || expiry <= now) return 'vencida';
  return receipt.validated ? 'pendiente_seña' : 'pendiente_validacion';
}
export function assistedErrorMessage(detail: string) {
  if (/venci|cancelad|vigencia/i.test(detail)) return 'La reserva ya no está vigente. Consultá su historial; no se habilitó ni acreditó un pago.';
  if (/referencia.*(registrad|duplic)|duplicate|unique/i.test(detail)) return 'Esa referencia ya está registrada. Revisá el recibo existente antes de volver a acreditar.';
  if (/reintento/i.test(detail)) return 'El recibo no coincide con el intento anterior. Revisá los datos; no se registró otro ingreso.';
  if (/administración|autorizad|permission/i.test(detail)) return 'Tu cuenta no tiene autorización para esta operación.';
  if (/saldo|distribución/i.test(detail)) return 'El importe no coincide con el saldo disponible por participante. Revisá la distribución.';
  return 'No se pudo completar la operación. Actualizá la reserva y revisá los datos antes de reintentar.';
}

export type AssistedReopenCandidate = { created_by?: string | null; reservation_status: string; amount_paid?: number | null };
/** Panel offer only; the server rechecks admin role, single-use authorization, expiry cancellation, validated payment and capacity. */
export const canOfferAssistedReopen = (r: AssistedReopenCandidate) =>
  r.created_by === 'public_assisted' && r.reservation_status === 'cancelada' && Number(r.amount_paid ?? 0) > 0;
