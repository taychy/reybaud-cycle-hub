import { describe, it, expect } from 'vitest';
import { onlineInventory } from './sl27Availability';
import { sanLuisCamps, sanLuisPackages } from './sanLuisPreRegistration';
describe.each(['full', 'mini'] as const)('San Luis %s · resguardo previo a la migración', (key) => {
  const e = sanLuisCamps[key].id;
  const [d, s, c, b] = sanLuisPackages[key];
  const legacy = { ok: true, total_capacity: 22, remaining: 5 };
  it('retiene una sola plaza aun al agotarse la doble', () => {
    expect(onlineInventory(e,d.id,legacy)).toMatchObject({ remaining: 4 });
    for(const remaining of [0,1]) expect(onlineInventory(e,d.id,{...legacy,remaining})).toMatchObject({ remaining: 0 });
  });
  it('respeta el servidor tras la migración incluso si se libera la cuarta cama', () => {
    for (const protected_count of [0,1]) for (const total_capacity of [22,23]) {
      const data = {...legacy, protected_count,total_capacity};
      expect(onlineInventory(e,d.id,data)).toBe(data);
    }
  });
  it('no afecta individuales, cabañas ni otros viajes', () => {
    for (const pack of [s,c,b]) expect(onlineInventory(e,pack.id,legacy)).toBe(legacy);
    expect(onlineInventory('other',d.id,legacy)).toBe(legacy);
  });
});
