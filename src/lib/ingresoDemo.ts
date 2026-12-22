// Simulación de /ingreso para revisar la devolución completa en el borrador privado.
// Solo se activa con el hostname exacto del borrador y ?demo=1. Son datos de prueba separados:
// nunca reemplazan al catálogo real, y en simulación no se navega, reserva ni envía nada.
import { PUBLIC_REFERENCE_SCHEDULE } from "@/lib/publicClassSchedule";
import type { IngresoBlock, IngresoCtx, IngresoPlan, IngresoService, SedeKey } from "@/lib/ingreso";

export const INGRESO_DEMO_HOST = "id-preview-19--6a1f3174-a013-459c-8bd9-30c01c52e32a.lovable.app";
export const INGRESO_DEMO_LABEL = "Simulación · 22 dic 2026 · sin reservas ni envíos";

export function isIngresoDemo(hostname: string, search: string): boolean {
  return hostname === INGRESO_DEMO_HOST && new URLSearchParams(search).get("demo") === "1";
}

/** Catálogo de prueba con la forma del real: los tres grupales no tienen clases_por_semana y se distinguen por frecuencia. */
export const DEMO_PLANS: IngresoPlan[] = [
  { id: "demo-1x", nombre: "Grupal 1 vez por semana", precio: 73500, moneda: "ARS", clases_por_semana: null, frecuencia: "1x_semana", categoria: "grupal", tipo_consumo: "mensual" },
  { id: "demo-2x", nombre: "Grupal 2 veces por semana", precio: 80000, moneda: "ARS", clases_por_semana: null, frecuencia: "2x_semana", categoria: "grupal", tipo_consumo: "mensual" },
  { id: "demo-libre", nombre: "Grupal pase libre", precio: 94000, moneda: "ARS", clases_por_semana: null, frecuencia: "mensual_libre", categoria: "grupal", tipo_consumo: "mensual" },
  // Deben quedar afuera de las cuotas grupales.
  { id: "demo-pista", nombre: "Pista 2x semana", precio: 140500, moneda: "ARS", clases_por_semana: 2, frecuencia: "2x_semana", categoria: "otro", tipo_consumo: "mensual" },
  { id: "demo-distancia", nombre: "Entrenamiento a distancia", precio: 60000, moneda: "ARS", clases_por_semana: null, frecuencia: "mensual_libre", categoria: "asesoria", tipo_consumo: "mensual" },
  { id: "demo-bono", nombre: "Bono 4 clases", precio: 50000, moneda: "ARS", clases_por_semana: 1, frecuencia: "1x_semana", categoria: "grupal", tipo_consumo: "bono" },
  { id: "demo-test", nombre: "Plan test 1x", precio: 10, moneda: "ARS", clases_por_semana: 1, frecuencia: "1x_semana", categoria: "grupal", tipo_consumo: "mensual" },
];

const DEMO_SERVICES: IngresoService[] = [
  { id: "demo-eval", slug: "clase-evaluatoria", nombre: "Clase evaluatoria", precio: 50500, moneda: "ARS" },
  { id: "demo-pers", slug: "personalizada", nombre: "Clase personalizada", precio: 50500, moneda: "ARS" },
  { id: "demo-pers90", slug: "personalizada-90", nombre: "Clase personalizada de 90 minutos", precio: 75750, moneda: "ARS" },
];

const LUN = 1, MIE = 3, JUE = 4, VIE = 5, SAB = 6;
const at = (slug: string, sede: SedeKey, dia_semana: number, ...horas: string[]): IngresoBlock[] =>
  horas.map((hora_inicio) => ({ slug, sede, dia_semana, hora_inicio }));

/** Bloques habituales verificados al 22/12/2026 (solo hora de inicio). */
const DEMO_BLOCKS: IngresoBlock[] = [
  ...at("clase-evaluatoria", "kdt", SAB, "11:30", "12:30"),
  ...at("clase-evaluatoria", "parque", LUN, "18:00", "19:00"),
  ...at("clase-evaluatoria", "parque", SAB, "13:30"),
  ...[LUN, MIE, VIE].flatMap((d) => at("clase-evaluatoria", "villa_nueva", d, "08:00")),
  ...at("personalizada", "kdt", SAB, "11:30", "12:30"),
  ...at("personalizada", "parque", LUN, "18:00", "19:00"),
  ...at("personalizada", "parque", JUE, "10:30", "12:30"),
  ...at("personalizada", "parque", SAB, "10:00"),
  ...at("personalizada-90", "parque", JUE, "10:30"),
];

export const DEMO_CTX: IngresoCtx = {
  schedule: { source: "reference", sedes: PUBLIC_REFERENCE_SCHEDULE },
  services: DEMO_SERVICES, blocks: DEMO_BLOCKS, plans: DEMO_PLANS,
};
