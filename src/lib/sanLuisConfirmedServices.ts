import { sanLuisPackages, type CampKey } from './sanLuisPreRegistration';

/** Confirmed commercial services, not an approval of the pending legal contract. */
export const sanLuisIncludedServices = [
  { key: 'jersey', label: 'Jersey oficial con selección de talle' },
  { key: 'personal_accident_insurance', label: 'Seguro de accidentes personales' },
  { key: 'coaches_guides', label: 'Entrenadores y guías' },
  { key: 'support_vehicle', label: 'Vehículo de apoyo en las salidas' },
  { key: 'basic_mechanic', label: 'Mecánico para asistencia básica' },
  { key: 'route_nutrition', label: 'Hidratación y nutrición en ruta' },
  { key: 'workshops', label: 'Talleres técnicos y tecnología' },
  { key: 'training', label: 'Entrenamientos' },
  { key: 'satellite_connectivity', label: 'Conectividad satelital durante los recorridos' },
  { key: 'staff_radios', label: 'Comunicación del staff por handys' },
] as const;
export const sanLuisExcludedServices = [
  'Transporte hasta San Luis', 'Traslado de bicicletas', 'Bebidas adicionales', 'Repuestos de bicicleta', 'Masajes',
] as const;

export function sanLuisPackageServices(camp: CampKey, packageId: string) {
  const pkg = sanLuisPackages[camp].find(p => p.id === packageId);
  if (!pkg) throw new Error('Paquete ajeno al camp');
  return { breakfast: true, lunch: pkg.meals, dinner: pkg.meals, included: sanLuisIncludedServices.map(s => s.key), extraNightIncluded: false };
}