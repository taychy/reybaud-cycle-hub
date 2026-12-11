// Pure rules for installment reminders, shared by the handler and its tests.
export const DEFAULT_REMINDERS_SENA = [0, 1, 3];
export const DEFAULT_REMINDERS_CUOTA = [-7, -2, 0, 3, 7];
export const DEFAULT_REMINDERS_ULTIMA = [-14, -7, -2, 0, 3, 7];

const INACTIVE = new Set(['cancelada', 'rechazada', 'expirada', 'lista_espera', 'cancelacion_solicitada']);

/** Cancelled, rejected, expired or waitlisted reservations never get payment reminders. */
export function reservationGetsReminders(r: { reservation_status?: string | null; cancelled_at?: string | null } | null | undefined): boolean {
  if (!r || r.cancelled_at) return false;
  return !INACTIVE.has(String(r.reservation_status ?? ''));
}

/** Days relative to the due date on which this installment is reminded. */
export function reminderOffsets(inst: { installment_type: string; installment_number: number }, snapshot: any): number[] {
  if (inst.installment_type === 'sena') return DEFAULT_REMINDERS_SENA;
  try {
    const tplInsts: any[] = Array.isArray(snapshot?.template?.installments) ? snapshot.template.installments : [];
    const found = tplInsts.find((t) => t.numero === inst.installment_number);
    if (found?.reminders_config?.length > 0) return found.reminders_config;
    return inst.installment_number === tplInsts.length ? DEFAULT_REMINDERS_ULTIMA : DEFAULT_REMINDERS_CUOTA;
  } catch {
    return DEFAULT_REMINDERS_CUOTA;
  }
}

/**
 * Who receives the participant reminder: the student record when there is one; a
 * participant without a student record only on trips charged through the standard
 * circuit by explicit admin decision (`nativeFlow`), using the email they booked with.
 */
export function reminderRecipient(
  alumno: { nombre: string; email: string | null } | null | undefined,
  reservation: { external_email?: string | null; external_first_name?: string | null },
  nativeFlow: boolean,
): { nombre: string; email: string } | null {
  if (alumno?.email) return { nombre: alumno.nombre, email: alumno.email };
  const email = String(reservation.external_email ?? '').trim().toLowerCase();
  if (nativeFlow && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { nombre: String(reservation.external_first_name ?? '').trim() || 'ciclista', email };
  return null;
}
