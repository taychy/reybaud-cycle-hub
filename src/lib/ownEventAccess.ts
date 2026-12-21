import { isLiveReservation, type IntakeReservation } from '@/lib/tripAdminIntake';

/** A student's own live reservations stay reachable from Eventos even when the academy subscription is overdue. Ownership is enforced by the database; this only decides what the tab shows. */
export interface OwnReservationRow extends IntakeReservation { event_id?: string | null }

/** Events where the student holds a reservation that is neither cancelled nor rejected. */
export const liveOwnEventIds = (rows: OwnReservationRow[] | null | undefined) =>
  new Set((rows ?? []).filter(r => r.event_id && isLiveReservation(r)).map(r => r.event_id as string));

/** Eventos tab mode: full catalogue, only the student's own live reservations, or blocked. */
export const eventsTabMode = (canViewEvents: boolean | undefined, liveOwnCount: number): 'full' | 'own_only' | 'blocked' =>
  canViewEvents ? 'full' : liveOwnCount > 0 ? 'own_only' : 'blocked';
