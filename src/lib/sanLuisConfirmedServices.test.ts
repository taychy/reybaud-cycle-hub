import { describe, expect, it } from 'vitest';
import { sanLuisPackageServices } from './sanLuisConfirmedServices';
import { sanLuisPackages } from './sanLuisPreRegistration';

describe('Servicios comerciales confirmados San Luis enero 2027', () => {
  const packages = (['full', 'mini'] as const).flatMap(camp => sanLuisPackages[camp].map(pkg => ({ camp, pkg })));
  it.each(packages)('$camp $pkg.id incluye desayuno aunque sea cabaña sin gastronomía', ({ camp, pkg }) => {
    expect(sanLuisPackageServices(camp, pkg.id).breakfast).toBe(true);
  });
  it.each(packages)('$camp $pkg.id distingue almuerzo y cena sin cambiar tarifa', ({ camp, pkg }) => {
    const services = sanLuisPackageServices(camp, pkg.id);
    expect(services.lunch).toBe(pkg.meals);
    expect(services.dinner).toBe(pkg.meals);
  });
  it('incluye todos los servicios confirmados en ambas duraciones', () => {
    for (const { camp, pkg } of packages) {
      expect(sanLuisPackageServices(camp, pkg.id).included).toEqual(['jersey', 'personal_accident_insurance', 'coaches_guides', 'support_vehicle', 'basic_mechanic', 'route_nutrition', 'workshops', 'training', 'satellite_connectivity', 'staff_radios']);
    }
  });
  it('no convierte noche extra ni paquete ajeno en servicio contratado', () => {
    expect(sanLuisPackageServices('full', sanLuisPackages.full[0].id).extraNightIncluded).toBe(false);
    expect(() => sanLuisPackageServices('mini', sanLuisPackages.full[0].id)).toThrow();
  });
});