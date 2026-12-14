import { describe, expect, it } from 'vitest';
import { canAssignSharedRoom, extraPlaceAction, hasExtraPlace, physicalPlaces, sharedCapacitySummary, roomNightOccupancy, staysOnNight, type SharedParticipant, type SharedRooming } from './sharedTripRooming';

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
  it('plaza adicional por excepción: una sola cabaña admite cuatro, la quinta no, y las plazas de venta no cambian', () => {
    const cab = (id: string, capacity = 3) => ({ id, name: id, capacity, group_key: 'cabana_3_plazas' });
    const dbl = { id: 'd1', name: 'd1', capacity: 2, group_key: 'hotel_doble' };
    const groups = [{ group_key: 'cabana_3_plazas', room_count: 3, places_per_room: 3, max_extra_place_units: 1 }, { group_key: 'hotel_doble', room_count: 10, places_per_room: 2 }];
    const person = (id: string, room_id: string | null): SharedParticipant => ({ ...mini, id, group_key: 'cabana_3_plazas', room_id });
    const base: SharedRooming = { ...data, groups, rooms: [cab('c1'), cab('c2'), cab('c3'), dbl], participants: [] };
    expect(extraPlaceAction(base.rooms[0], base)).toBe('enable');
    expect(extraPlaceAction(dbl, base)).toBeNull();
    const four = [person('p1', 'c1'), person('p2', 'c1'), person('p3', 'c1'), person('p4', 'c1')];
    const exc: SharedRooming = { ...base, rooms: [cab('c1', 4), cab('c2'), cab('c3'), dbl], participants: four.slice(0, 3) };
    expect(hasExtraPlace(exc.rooms[0], exc)).toBe(true);
    expect(canAssignSharedRoom(exc.rooms[0], person('p4', null), exc)).toBe(true);
    expect(extraPlaceAction(exc.rooms[0], exc)).toBe('revert'); // tres ocupantes: puede volver a 3
    expect(extraPlaceAction(exc.rooms[1], exc)).toBeNull(); // segunda excepción no se ofrece
    const full4 = { ...exc, participants: four };
    expect(canAssignSharedRoom(full4.rooms[0], person('p5', null), full4)).toBe(false);
    expect(extraPlaceAction(full4.rooms[0], full4)).toBe('revert_blocked');
    expect(canAssignSharedRoom(full4.rooms[1], person('p5', null), { ...full4, participants: [...four, person('a', 'c2'), person('b', 'c2'), person('c', 'c2')] })).toBe(false); // otra cabaña sigue en 3
    expect(physicalPlaces(exc) - physicalPlaces(base)).toBe(1);
    const cabins = (d: SharedRooming) => sharedCapacitySummary(d, 39).groups.find(g => g.group_key === 'cabana_3_plazas')!.places;
    expect([cabins(base), cabins(exc), sharedCapacitySummary(exc, 39).total, sharedCapacitySummary(exc, 39).free]).toEqual([9, 9, 39, sharedCapacitySummary({ ...base, participants: exc.participants }, 39).free]);
  });
});
