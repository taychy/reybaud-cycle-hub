/** «Mi equipamiento»: reglas puras del checklist de materiales del alumno. */
export type EquipPrioridad = "alta" | "media" | "opcional";
export type EquipEstado = "tengo" | "pendiente" | "no_aplica";

export interface EquipItem {
  id: string;
  etapa: number;
  orden: number;
  nombre: string;
  prioridad: EquipPrioridad;
  descripcion: string;
  marcas: string[];
  obligatorio: boolean;
}

export type EquipEstados = Record<string, EquipEstado | undefined>;

export const EQUIP_ETAPAS: { etapa: number; titulo: string; notas: string[] }[] = [
  { etapa: 1, titulo: "Arrancar", notas: [] },
  {
    etapa: 2, titulo: "Autonomía",
    notas: [
      "Cámara según tu cubierta: ruta 700×28 → 700×25–32C; gravel 700×40 → 700×35–45C; MTB 29×2.25 → 29×2.10–2.40.",
      "Verificá el rango que indica el fabricante y el largo y tipo de válvula (Presta o Schrader).",
    ],
  },
  { etapa: 3, titulo: "Clima", notas: ["Con frío, el abrigo es prioritario. Vestite en capas."] },
  { etapa: 4, titulo: "Tecnología", notas: [] },
];

export const PRIORIDAD_LABEL: Record<EquipPrioridad, string> = { alta: "Alta", media: "Media", opcional: "Opcional" };
const PRIORIDAD_ORDEN: Record<EquipPrioridad, number> = { alta: 0, media: 1, opcional: 2 };

export const ESTADO_LABEL: Record<EquipEstado, string> = { tengo: "Tengo", pendiente: "Pendiente", no_aplica: "No aplica" };

/** Sitios oficiales ya usados en la app (sponsors). Las demás marcas se muestran sin enlace. */
export const MARCA_LINKS: Record<string, string> = {
  SCOTT: "https://www.scott-sports.com/",
  Santini: "https://santinicycling.com.ar/",
};

export const estadoDe = (estados: EquipEstados, id: string): EquipEstado => estados[id] ?? "pendiente";

/** Un material obligatorio (casco) nunca puede quedar como «no aplica». */
export const estadosPermitidos = (item: Pick<EquipItem, "obligatorio">): EquipEstado[] =>
  item.obligatorio ? ["tengo", "pendiente"] : ["tengo", "pendiente", "no_aplica"];

/** Progreso sobre lo que aplica: los «no aplica» no cuentan ni a favor ni en contra. */
export function progresoEquip(items: EquipItem[], estados: EquipEstados) {
  const aplican = items.filter((i) => estadoDe(estados, i.id) !== "no_aplica");
  const tengo = aplican.filter((i) => estadoDe(estados, i.id) === "tengo").length;
  const total = aplican.length;
  return { tengo, total, pct: total === 0 ? 0 : Math.round((tengo / total) * 100) };
}

/** Pendientes ordenados por prioridad (alta → media → opcional) y luego por etapa y orden. */
export function pendientesPorPrioridad(items: EquipItem[], estados: EquipEstados): EquipItem[] {
  return items
    .filter((i) => estadoDe(estados, i.id) === "pendiente")
    .sort((a, b) => PRIORIDAD_ORDEN[a.prioridad] - PRIORIDAD_ORDEN[b.prioridad] || a.etapa - b.etapa || a.orden - b.orden);
}
