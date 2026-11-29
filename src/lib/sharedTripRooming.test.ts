import { describe, expect, it } from 'vitest';
import { canAssignSharedRoom, roomNightOccupancy, staysOnNight, type SharedParticipant, type SharedRooming } from './sharedTripRooming';

const full: SharedParticipant = { id: 'full', name: 'Full', event: 'Full', package: 'Doble', group_key: 'hotel_doble', check_in: '2027-01-18', check_out: '2027-01-24', room_id: 'double', companions: [] };
const mini: SharedParticipant = { ...full, id: 'mini', event: 'Mini', check_in: '2027-01-21' };
const data: SharedRooming = { shared: true, nights: ['2027-01-18','2027-01-19','2027-01-20','2027-01-21','2027-01-22','2027-01-23'], rooms: [{ id: 'double', name: 'INTERNO', capacity: 2, group_key: 'hotel_doble' }], participants: [full,mini], groups: [] };
describe('Rooming compartido Full/Mini', () => {
  it('Full aloja del 18 al 23, nunca la noche del checkout 24', () => { expect(staysOnNight(full,'2027-01-18')).toBe(true); expect(staysOnNight(full,'2027-01-24')).toBe(false); });
  it('Mini aloja del 21 al 23, nunca el 20', () => { expect(staysOnNight(mini,'2027-01-21')).toBe(true); expect(staysOnNight(mini,'2027-01-20')).toBe(false); });
  it('Full y Mini comparten las dos plazas en sus noches simultáneas', () => { expect(roomNightOccupancy('double','2027-01-20',data.participants)).toBe(1); expect(roomNightOccupancy('double','2027-01-21',data.participants)).toBe(2); });
  it('rechaza una tercera persona en doble', () => { expect(canAssignSharedRoom(data.rooms[0],{...mini,id:'third',room_id:null},data)).toBe(false); });
  it('no cambia la modalidad para acomodar un individual en doble', () => { expect(canAssignSharedRoom(data.rooms[0],{...mini,group_key:'hotel_individual'},data)).toBe(false); });
  it('una asignación propia no cuenta dos veces', () => { expect(canAssignSharedRoom(data.rooms[0],full,data)).toBe(true); });
  it('permite una cabaña de tres, no cuatro, independientemente de comidas', () => { const room={id:'cabin',name:'INTERNO',capacity:3,group_key:'cabana_3_plazas'}; const person={...mini,id:'c3',group_key:room.group_key,room_id:null}; const d={...data,participants:[{...person,id:'c1',room_id:'cabin'},{...person,id:'c2',room_id:'cabin'}]}; expect(canAssignSharedRoom(room,person,d)).toBe(true); expect(canAssignSharedRoom(room,{...person,id:'c4'},{...d,participants:[...d.participants,{...person,room_id:'cabin'}]})).toBe(false); });
});