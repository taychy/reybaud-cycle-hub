import { describe, expect, it } from 'vitest';
import { sharedCapacitySummary, type SharedRooming } from './sharedTripRooming';

const person = (id: string, event: string, group_key: string, check_in: string, room_id: string | null = null) =>
  ({ id, name: id, event, package: 'p', group_key, check_in, check_out: '2027-01-24', room_id, companions: [] });
const data: SharedRooming = {
  shared: true, pool_id: 'pool',
  nights: ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23'],
  groups: [{ group_key: 'hotel_individual', room_count: 10, places_per_room: 1 }, { group_key: 'hotel_doble', room_count: 10, places_per_room: 2 }, { group_key: 'cabana_3_plazas', room_count: 3, places_per_room: 3 }],
  rooms: [{ id: 'i1', name: 'INTERNO · 01 (provisional)', capacity: 1, group_key: 'hotel_individual' }, { id: 'd1', name: 'd1', capacity: 2, group_key: 'hotel_doble' }, { id: 'd2', name: 'd2', capacity: 2, group_key: 'hotel_doble' }],
  participants: [person('a', 'Full', 'hotel_individual', '2027-01-18', 'i1'), person('b', 'Full', 'hotel_doble', '2027-01-18'), person('c', 'Mini', 'hotel_doble', '2027-01-21'), person('d', 'Mini', 'cabana_3_plazas', '2027-01-21')],
};

describe('sharedCapacitySummary', () => {
  it('descuenta plazas por reserva, no por habitación asignada', () => {
    const s = sharedCapacitySummary(data, 39);
    expect(s).toMatchObject({ total: 39, reserved: 4, free: 35 });
    expect(s.groups.reduce((n, g) => n + g.places, 0)).toBe(39);
    expect(s.groups.find(g => g.group_key === 'hotel_doble')).toMatchObject({ units: 10, places: 20, reserved: 2, free: 18, unitsAssigned: 0, unitsUnassigned: 2 });
    expect(s.groups.find(g => g.group_key === 'hotel_individual')).toMatchObject({ reserved: 1, free: 9, unitsAssigned: 1 });
  });
  it('cuenta cada noche según las fechas de cada camp', () => {
    const s = sharedCapacitySummary(data, 39);
    expect(s.perNight[0]).toMatchObject({ night: '2027-01-18', reserved: 2, free: 37, unassigned: 1 });
    expect(s.perNight[3]).toMatchObject({ night: '2027-01-21', reserved: 4, free: 35, unassigned: 3 });
    expect(s.byEvent).toEqual([{ event: 'Full', reserved: 2 }, { event: 'Mini', reserved: 2 }]);
  });
  it('resta retenciones de solicitudes y nunca muestra negativos', () => {
    expect(sharedCapacitySummary(data, 39, 3).free).toBe(32);
    expect(sharedCapacitySummary(data, 3, 2).free).toBe(0);
  });
  it('usa una única fuente comercial para ambos camps, separando protegidas, reservas y camas extra', () => {
    const commercial: NonNullable<SharedRooming['commercial']> = {
      total_capacity: 23, reserved_count: 15, protected_count: 1, held_count: 0, remaining: 7,
      groups: [
        { group_key: 'hotel_doble', group_capacity: 10, reserved_count: 5, protected_count: 1, held_count: 0, remaining: 4 },
        { group_key: 'hotel_individual', group_capacity: 3, reserved_count: 3, protected_count: 0, held_count: 0, remaining: 0 },
        { group_key: 'cabana_3_plazas', group_capacity: 10, reserved_count: 7, protected_count: 0, held_count: 0, remaining: 3 },
      ],
      nights: [
        { night: '2027-01-20', capacity: 17, reserved_count: 9, protected_count: 1, held_count: 0, remaining: 7 },
        { night: '2027-01-21', capacity: 23, reserved_count: 15, protected_count: 1, held_count: 0, remaining: 7 },
      ],
    };
    const s = sharedCapacitySummary({ ...data, commercial }, null);
    expect(s).toMatchObject({ total: 23, reserved: 15, protected: 1, held: 0, free: 7 });
    expect(s.groups.map(g => g.free)).toEqual([0, 4, 3]);
    expect(s.groups[2].places).toBe(10);
    expect(s.perNight[2]).toMatchObject({ capacity: 17, reserved: 9, protected: 1, free: 7 });
    expect(s.perNight[3]).toMatchObject({ capacity: 23, reserved: 15, protected: 1, free: 7 });
    expect(s.perNight[0].free).toBeNull();
    const formal = { ...commercial, held_count: 1, protected_count: 0 };
    expect(sharedCapacitySummary({ ...data, commercial: formal }, 22, 1)).toMatchObject({ free: 7, protected: 0, held: 1 });
  });
  it('sin total conocido no informa disponibilidad', () => {
    const s = sharedCapacitySummary(data, null);
    expect(s.free).toBeNull();
    expect(s.perNight.every(n => n.free === null)).toBe(true);
  });
});
