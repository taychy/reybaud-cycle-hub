import { sanLuisCamps } from '@/lib/sanLuisPreRegistration';

/** Rules for starting a new enrolment from Administration on shared-lodging trips. Reads only; the server stays the authority. */
export interface IntakeReservation { alumno_id?: string | null; reservation_status?: string | null; cancelled_at?: string | null }
export const isLiveReservation = (r: IntakeReservation) => !r.cancelled_at && r.reservation_status !== 'cancelada' && r.reservation_status !== 'rechazada';
/** Students who cannot be added again: only those holding a live reservation. A cancelled one is history, never a block. */
export const liveAlumnoIds = (rows: IntakeReservation[]) => new Set(rows.filter(r => r.alumno_id && isLiveReservation(r)).map(r => r.alumno_id as string));
/** Students whose only trace in the event is a cancelled or rejected reservation. */
export function historyAlumnoIds(rows: IntakeReservation[]) {
  const live = liveAlumnoIds(rows);
  return new Set(rows.filter(r => r.alumno_id && !live.has(r.alumno_id)).map(r => r.alumno_id as string));
}
/** Private enrolment page of a shared-lodging camp with the package preselected; null when the event has no such page. */
export function assistedIntakeLink(origin: string, eventId: string, packageId?: string | null) {
  const camp = (Object.keys(sanLuisCamps) as (keyof typeof sanLuisCamps)[]).find(k => sanLuisCamps[k].id === eventId);
  if (!camp) return null;
  const url = new URL('/san-luis-2027', origin);
  url.searchParams.set('camp', camp);
  if (packageId) url.searchParams.set('paquete', packageId);
  return url.toString();
}
export interface IntakeCapacity { ok?: boolean; remaining?: number; limit_reason?: string | null }
/** Availability sentence for the chosen package; unknown fails closed (no link offered). */
export function intakeAvailability(c: IntakeCapacity | null | undefined): { canInvite: boolean; text: string } {
  if (!c || c.ok !== true || typeof c.remaining !== 'number') return { canInvite: false, text: 'No se pudo leer la disponibilidad de este paquete. No envíes el enlace hasta verla.' };
  if (c.remaining <= 0) return { canInvite: false, text: `Sin plazas para este paquete${c.limit_reason ? `: ${c.limit_reason}` : ''}. Elegí otro paquete o liberá una plaza antes de enviar el enlace.` };
  return { canInvite: true, text: `${c.remaining} plaza(s) disponibles para este paquete, contando Camp completo y Mini Camp juntos.` };
}
/** Turns the server's refusals into an explanation with the next step, instead of a raw error. */
export function intakeBlockMessage(detail: string | undefined) {
  const d = detail ?? '';
  if (/Reserva y cobro bloqueados/i.test(d)) return 'En este viaje Administración no crea la reserva en nombre de la persona: nace cuando el participante elige el paquete y acepta las condiciones desde su enlace. Abrí «Agregar» y copiá el enlace de inscripción.';
  if (/reactivar un cupo liberado/i.test(d)) return 'En este viaje una reserva cancelada no se reactiva: queda como historial. Para que la persona vuelva, iniciá una inscripción nueva desde «Agregar».';
  if (/Confirmación bloqueada|Cobro y confirmación bloqueados/i.test(d)) return 'Esta reserva no se confirma a mano: se confirma cuando el participante aceptó las condiciones y la seña queda registrada con «Registrar pago».';
  if (/inmutables/i.test(d)) return 'El paquete, el precio y la identidad de esta reserva no se editan directamente. Usá el cambio de paquete o la vinculación a ficha, que dejan registro.';
  if (/reserva activa|fechas superpuestas/i.test(d)) return 'Esta persona ya tiene una reserva vigente en estas fechas. Abrila desde el listado; no se crea una segunda.';
  if (/No hay plazas|plazas suficientes/i.test(d)) return 'No quedan plazas para ese paquete en el alojamiento compartido. Elegí otro paquete o liberá una plaza.';
  return d || 'No se pudo completar el alta.';
}
