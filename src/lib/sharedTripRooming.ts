export interface SharedRoom { id: string; name: string; capacity: number; group_key: string }
export interface SharedParticipant { id: string; name: string; event: string; package: string; group_key: string; check_in: string; check_out: string; room_id: string | null; companions: string[] }
export interface SharedRooming { shared: boolean; pool_id?: string; nights: string[]; rooms: SharedRoom[]; participants: SharedParticipant[]; groups: { group_key: string; room_count: number; places_per_room: number }[] }

// Literal ISO dates; checkout is exclusive. Rooming never derives sellable places.
export const staysOnNight = (person: SharedParticipant, night: string) => person.check_in <= night && person.check_out > night;
export function roomNightOccupancy(roomId: string, night: string, participants: SharedParticipant[], excluding?: string) {
  return participants.filter(p => p.id !== excluding && p.room_id === roomId && staysOnNight(p, night)).length;
}
export function canAssignSharedRoom(room: SharedRoom, person: SharedParticipant, data: SharedRooming) {
  return room.group_key === person.group_key && data.nights.filter(n => staysOnNight(person, n)).every(n => roomNightOccupancy(room.id, n, data.participants, person.id) < room.capacity);
}
export const sharedGroupLabel = (key: string) => key === 'hotel_individual' ? 'Individual' : key === 'hotel_doble' ? 'Doble' : key === 'cabana_3_plazas' ? 'Cabaña triple' : key;
/**
 * Sold places vs physical units, kept apart: a place is taken by an active reservation (or a request hold),
 * whether or not a unit was assigned; an unassigned unit is never a free place. Unknown total fails closed (null).
 */
export function sharedCapacitySummary(data: SharedRooming, totalCapacity: number | null, heldPlaces = 0) {
  const count = (night: string, group?: string) => data.participants.filter(p => staysOnNight(p, night) && (!group || p.group_key === group)).length;
  const perNight = data.nights.map(night => {
    const reserved = count(night);
    return { night, reserved, unassigned: data.participants.filter(p => staysOnNight(p, night) && !p.room_id).length, free: totalCapacity == null ? null : Math.max(0, totalCapacity - reserved - heldPlaces) };
  });
  const peak = Math.max(0, ...perNight.map(n => n.reserved));
  const groups = data.groups.map(g => {
    const places = g.room_count * g.places_per_room;
    const reserved = Math.max(0, ...data.nights.map(n => count(n, g.group_key)));
    const rooms = data.rooms.filter(r => r.group_key === g.group_key);
    const unitsAssigned = rooms.filter(r => data.participants.some(p => p.room_id === r.id)).length;
    return { group_key: g.group_key, units: g.room_count, places, reserved, free: Math.max(0, places - reserved), unitsAssigned, unitsUnassigned: rooms.length - unitsAssigned };
  });
  const byEvent = [...new Set(data.participants.map(p => p.event))].map(event => ({ event, reserved: data.participants.filter(p => p.event === event).length }));
  return { total: totalCapacity, reserved: data.participants.length, held: heldPlaces, free: totalCapacity == null ? null : Math.max(0, totalCapacity - peak - heldPlaces), perNight, groups, byEvent };
}
export async function hashParticipantSecret(secret: string) {
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Código inválido');
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}