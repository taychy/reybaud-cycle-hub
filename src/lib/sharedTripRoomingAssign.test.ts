import { describe, expect, it } from 'vitest';
import { assignableParticipants, assignableRooms, sharedRoomAuditNote, sharedRoomLabel, type SharedRooming } from './sharedTripRooming';

const person = (id: string, group_key: string, check_in: string, room_id: string | null = null) => ({ id, name: id, event: check_in === '2027-01-18' ? 'Full' : 'Mini', package: group_key, group_key, check_in, check_out: '2027-01-24', room_id, companions: [] });
const data: SharedRooming = {
  shared: true, nights: ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23'], groups: [],
  rooms: [
    { id: 'd1', name: 'INTERNO · hotel_doble · 01 (provisional)', capacity: 2, group_key: 'hotel_doble' },
    { id: 'd2', name: 'INTERNO · hotel_doble · 02 (provisional)', real_name: ' 204 ', capacity: 2, group_key: 'hotel_doble' },
    { id: 'i1', name: 'INTERNO · hotel_individual · 01 (provisional)', capacity: 1, group_key: 'hotel_individual' },
  ],
  participants: [person('full1', 'hotel_doble', '2027-01-18', 'd1'), person('mini1', 'hotel_doble', '2027-01-21', 'd1'), person('mini2', 'hotel_doble', '2027-01-21'), person('solo', 'hotel_individual', '2027-01-18')],
};

describe('Asignación en alojamiento compartido', () => {
  it('ofrece solo unidades de la misma modalidad y con plaza todas las noches', () => {
    expect(assignableRooms(data.participants[2], data).map(r => r.id)).toEqual(['d2']); // d1 llena del 21 al 23; individual incompatible
    expect(assignableRooms(data.participants[3], data).map(r => r.id)).toEqual(['i1']);
    expect(assignableRooms(data.participants[0], data).map(r => r.id)).toEqual(['d2']); // traslado: nunca su propia unidad
  });
  it('Full y Mini comparten la misma unidad; una unidad llena no admite más', () => {
    expect(assignableParticipants(data.rooms[0], data)).toEqual([]);
    expect(assignableParticipants(data.rooms[1], data).map(p => p.id)).toEqual(['mini2', 'full1', 'mini1']); // sin unidad primero
    expect(assignableParticipants(data.rooms[2], data).map(p => p.id)).toEqual(['solo']);
  });
  it('la nota automática describe la operación y no afirma comprobaciones', () => {
    const [d1, d2] = data.rooms;
    for (const note of [sharedRoomAuditNote(undefined, d1), sharedRoomAuditNote(d1, d2), sharedRoomAuditNote(d1, undefined)]) {
      expect(note.trim().length).toBeGreaterThanOrEqual(5);
      expect(note).toContain('Sin constancia de verificación de compañeros ni de consentimiento');
    }
    expect(sharedRoomAuditNote(undefined, d1)).toContain('asignación a INTERNO · hotel_doble · 01');
    expect(sharedRoomAuditNote(d1, d2)).toContain('traslado de INTERNO · hotel_doble · 01 (provisional) a INTERNO · hotel_doble · 02');
    expect(sharedRoomLabel(d2)).toBe('204');
    expect(sharedRoomLabel(d1)).toBe(d1.name);
  });
});
