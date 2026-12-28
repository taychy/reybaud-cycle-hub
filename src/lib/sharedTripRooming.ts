export interface SharedRoom { id: string; name: string; real_name?: string | null; capacity: number; group_key: string }
export interface SharedParticipant { id: string; name: string; event: string; package: string; group_key: string; check_in: string; check_out: string; room_id: string | null; companions: string[] }
interface CommercialCounts {
  reserved_count: number;
  protected_count: number;
  held_count: number;
  remaining: number;
}
interface CommercialRooming extends CommercialCounts {
  total_capacity: number;
  groups: (CommercialCounts & { group_key: string; group_capacity: number })[];
  nights: (CommercialCounts & { night: string; capacity: number })[];
}
export interface SharedRooming { commercial?: CommercialRooming; shared: boolean; pool_id?: string; nights: string[]; rooms: SharedRoom[]; participants: SharedParticipant[]; groups: { group_key: string; room_count: number; places_per_room: number; max_extra_place_units?: number }[] }

// Literal ISO dates; checkout is exclusive. Rooming never derives sellable places.
export const staysOnNight = (person: SharedParticipant, night: string) => person.check_in <= night && person.check_out > night;
export function roomNightOccupancy(roomId: string, night: string, participants: SharedParticipant[], excluding?: string) {
  return participants.filter(p => p.id !== excluding && p.room_id === roomId && staysOnNight(p, night)).length;
}
export function canAssignSharedRoom(room: SharedRoom, person: SharedParticipant, data: SharedRooming) {
  return room.group_key === person.group_key && data.nights.filter(n => staysOnNight(person, n)).every(n => roomNightOccupancy(room.id, n, data.participants, person.id) < room.capacity);
}
/** Confirmed places of the unit's lodging group; the commercial figure, never raised by an exception. */
export const roomBasePlaces = (room: SharedRoom, data: SharedRooming) => data.groups.find(g => g.group_key === room.group_key)?.places_per_room ?? room.capacity;
/** Unit holding one extra physical place by audited administrative exception. */
export const hasExtraPlace = (room: SharedRoom, data: SharedRooming) => room.capacity > roomBasePlaces(room, data);
/** Physical beds across units, exceptions included. Informational only: sellable places come from the pool, never from this. */
export const physicalPlaces = (data: SharedRooming) => data.rooms.reduce((n, r) => n + r.capacity, 0);
/**
 * What the manager may offer for a unit: enable the extra place (group allows it and its allowance is unused),
 * revert it, or explain why reverting is blocked (some night holds more people than the base places). The server rechecks.
 */
export function extraPlaceAction(room: SharedRoom, data: SharedRooming): 'enable' | 'revert' | 'revert_blocked' | null {
  const allowed = data.groups.find(g => g.group_key === room.group_key)?.max_extra_place_units ?? 0;
  if (hasExtraPlace(room, data)) return roomPeakOccupancy(room, data) > roomBasePlaces(room, data) ? 'revert_blocked' : 'revert';
  if (allowed < 1) return null;
  return data.rooms.filter(r => r.group_key === room.group_key && r.id !== room.id && hasExtraPlace(r, data)).length < allowed ? 'enable' : null;
}
/** Real name or number once known; otherwise the internal provisional code. */
export const sharedRoomLabel = (room: SharedRoom) => room.real_name?.trim() || room.name;
/** Units a person may be placed in or moved to: same lodging group and room on every night of the stay. The server rechecks under lock. */
export const assignableRooms = (person: SharedParticipant, data: SharedRooming) => data.rooms.filter(r => r.id !== person.room_id && canAssignSharedRoom(r, person, data));
/** People who may be added to a unit (unassigned first, then those who would be moved from another unit). */
export const assignableParticipants = (room: SharedRoom, data: SharedRooming) =>
  data.participants.filter(p => p.room_id !== room.id && canAssignSharedRoom(room, p, data)).sort((a, b) => Number(!!a.room_id) - Number(!!b.room_id) || a.name.localeCompare(b.name));
/** Peak occupancy of a unit across the nights of the pool. */
export const roomPeakOccupancy = (room: SharedRoom, data: SharedRooming) => Math.max(0, ...data.nights.map(n => roomNightOccupancy(room.id, n, data.participants)));
/**
 * Automatic audit note for the assignment RPC. It records only what happened (an administrative operation from the
 * lodging manager) and states that no companion or consent check is on record; it never claims a review took place.
 */
export function sharedRoomAuditNote(from: SharedRoom | undefined, to: SharedRoom | undefined) {
  const what = from && to ? `traslado de ${from.name} a ${to.name}` : to ? `asignación a ${to.name}` : `retiro de ${from?.name ?? 'su unidad'}`;
  return `Operación administrativa desde el gestor de alojamiento: ${what}. Sin constancia de verificación de compañeros ni de consentimiento.`;
}
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const matchesParticipantSearch = (p: SharedParticipant, query: string) => fold(query).split(/\s+/).filter(Boolean).every(w => fold(`${p.name} ${p.event} ${p.package}`).includes(w));
export const sharedGroupLabel = (key: string) => key === 'hotel_individual' ? 'Individual' : key === 'hotel_doble' ? 'Doble' : key === 'cabana_3_plazas' ? 'Cabaña triple' : key;
/**
 * Sold places vs physical units, kept apart: a place is taken by an active reservation (or a request hold),
 * whether or not a unit was assigned; an unassigned unit is never a free place. Unknown total fails closed (null).
 */
export function sharedCapacitySummary(data: SharedRooming, totalCapacity: number | null, heldPlaces = 0) {
  // The server accounts for mixed room sizes, dates, non-resellable places and pending requests.
  const commercial = data.commercial;
  const count = (night: string, group?: string) => data.participants.filter(p => staysOnNight(p, night) && (!group || p.group_key === group)).length;
  const perNight = data.nights.map(night => {
    const day = commercial?.nights.find(x => x.night === night);
    const reserved = day?.reserved_count ?? count(night);
    const unassigned = data.participants.filter(p => staysOnNight(p, night) && !p.room_id).length;
    const free = commercial ? day?.remaining ?? null : totalCapacity == null ? null : Math.max(0, totalCapacity - reserved - heldPlaces);
    return { night, reserved, unassigned, free, capacity: day?.capacity, protected: day?.protected_count, held: day?.held_count };
  });
  const peak = Math.max(0, ...perNight.map(n => n.reserved));
  const groups = data.groups.map(g => {
    const group = commercial?.groups.find(x => x.group_key === g.group_key);
    const places = group?.group_capacity ?? g.room_count * g.places_per_room;
    const reserved = group?.reserved_count ?? Math.max(0, ...data.nights.map(n => count(n, g.group_key)));
    const free = commercial ? group?.remaining ?? null : totalCapacity == null ? null : Math.max(0, places - reserved);
    const rooms = data.rooms.filter(r => r.group_key === g.group_key);
    const unitsAssigned = rooms.filter(r => data.participants.some(p => p.room_id === r.id)).length;
    return { group_key: g.group_key, units: g.room_count, places, reserved, free, protected: group?.protected_count, held: group?.held_count, unitsAssigned, unitsUnassigned: rooms.length - unitsAssigned };
  });
  const byEvent = [...new Set(data.participants.map(p => p.event))].map(event => ({ event, reserved: data.participants.filter(p => p.event === event).length }));
  return {
    total: commercial?.total_capacity ?? totalCapacity,
    reserved: commercial?.reserved_count ?? data.participants.length,
    held: commercial?.held_count ?? heldPlaces,
    protected: commercial?.protected_count ?? 0,
    free: commercial ? commercial.remaining ?? null : totalCapacity == null ? null : Math.max(0, totalCapacity - peak - heldPlaces),
    perNight, groups, byEvent,
  };
}
export async function hashParticipantSecret(secret: string) {
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Código inválido');
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}
