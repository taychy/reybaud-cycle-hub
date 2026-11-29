export interface SharedRoom { id: string; name: string; capacity: number; group_key: string }
export interface SharedParticipant { id: string; name: string; event: string; package: string; group_key: string; check_in: string; check_out: string; room_id: string | null; companions: string[] }
export interface SharedRooming { shared: boolean; nights: string[]; rooms: SharedRoom[]; participants: SharedParticipant[]; groups: { group_key: string; room_count: number; places_per_room: number }[] }

// Literal ISO dates; checkout is exclusive. Rooming never derives sellable places.
export const staysOnNight = (person: SharedParticipant, night: string) => person.check_in <= night && person.check_out > night;
export function roomNightOccupancy(roomId: string, night: string, participants: SharedParticipant[], excluding?: string) {
  return participants.filter(p => p.id !== excluding && p.room_id === roomId && staysOnNight(p, night)).length;
}
export function canAssignSharedRoom(room: SharedRoom, person: SharedParticipant, data: SharedRooming) {
  return room.group_key === person.group_key && data.nights.filter(n => staysOnNight(person, n)).every(n => roomNightOccupancy(room.id, n, data.participants, person.id) < room.capacity);
}
export async function hashParticipantSecret(secret: string) {
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Código inválido');
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}