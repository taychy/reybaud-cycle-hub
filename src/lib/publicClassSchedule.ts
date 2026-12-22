// Horario regular público, compartido por /conecta e /ingreso.
// Fuente: RPC `get_public_class_schedule` (sql/pending/public_class_schedule.sql). Mientras no esté
// instalada se usa la grilla de referencia de diciembre, válida solo hasta REFERENCE_VALID_UNTIL.
// Nunca simula disponibilidad: sin datos, la pantalla deriva al equipo.
import { supabase } from "@/integrations/supabase/client";
import { CLASS_DAYS, type ClassDay, type SedeSchedule } from "@/lib/classSchedules";
import { todayAR } from "@/lib/scheduledTariff";

export const REFERENCE_VALID_UNTIL = "2026-12-31";
export const REFERENCE_LABEL = "Horarios de referencia de diciembre";
/** Avisos de cierre de diciembre 2026: acompañan siempre a la grilla de referencia, en /conecta y en /ingreso. */
export const REFERENCE_NOTICES = [
  "24 y 31/12: solo hay actividad en Villa Nueva.",
  "25/12: sin actividad en ninguna sede.",
  "KDT y Parque Sarmiento: desde el 18/12 no quedan jueves con clase en diciembre.",
];

const slot = (days: ClassDay[], time: string, pelotones: string[]) => ({ days, time, pelotones, teachers: [] as string[] });

/** Referencia de diciembre 2026 aprobada para público. Sin profesores ni Formación (programa cerrado). */
export const PUBLIC_REFERENCE_SCHEDULE: SedeSchedule[] = [
  { sede: "KDT", slots: [
    slot(["Martes", "Jueves"], "08:30–10:00", ["G1", "G2", "G3"]),
    slot(["Martes", "Jueves"], "18:30–20:00", ["G1"]),
    slot(["Miércoles"], "18:30–20:00", ["G1", "G2", "G3"]),
    slot(["Sábado"], "09:00–11:00", ["G1", "G2", "G3"]),
    slot(["Sábado"], "11:00–12:30", ["G4", "Inicial"]),
  ] },
  { sede: "Parque Sarmiento", slots: [
    slot(["Miércoles"], "18:00–19:30", ["G3", "G4"]),
    slot(["Jueves"], "10:30–12:00", ["G3", "G4"]),
  ] },
  { sede: "Villa Nueva", slots: [slot(["Martes", "Jueves"], "08:00–10:00", ["G1", "G2", "G3"])] },
];

export interface PublicSchedule { source: "live" | "reference" | "none"; sedes: SedeSchedule[] }

export function referenceSchedule(today: string): PublicSchedule {
  return today <= REFERENCE_VALID_UNTIL
    ? { source: "reference", sedes: PUBLIC_REFERENCE_SCHEDULE }
    : { source: "none", sedes: [] };
}

export interface PublicScheduleRow { sede: string; dia_semana: number; hora_inicio: string; hora_fin: string; grupos: string[] | null }
const DOW: ClassDay[] = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const hhmm = (t: string) => String(t ?? "").slice(0, 5);
const isClosedProgram = (g: string) => /formaci/i.test(g);

/** Filas de la RPC (0 = domingo) → grilla por sede, uniendo días que comparten franja y grupos. */
export function rowsToSchedule(rows: PublicScheduleRow[]): SedeSchedule[] {
  const bySede = new Map<string, Map<string, { days: Set<ClassDay>; time: string; pelotones: string[] }>>();
  for (const r of rows ?? []) {
    const day = DOW[r.dia_semana];
    const grupos = Array.from(new Set((r.grupos ?? []).map((g) => g.trim()).filter((g) => g && !isClosedProgram(g)))).sort();
    if (!r.sede || !day || !grupos.length || !hhmm(r.hora_inicio)) continue;
    const time = `${hhmm(r.hora_inicio)}–${hhmm(r.hora_fin)}`;
    const key = `${time}|${grupos.join("/")}`;
    const m = bySede.get(r.sede) ?? new Map();
    bySede.set(r.sede, m);
    const cur = m.get(key) ?? { days: new Set<ClassDay>(), time, pelotones: grupos };
    cur.days.add(day);
    m.set(key, cur);
  }
  return Array.from(bySede.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([sede, m]) => ({
    sede,
    slots: Array.from(m.values()).map((s) => ({
      days: CLASS_DAYS.filter((d) => s.days.has(d)), time: s.time, pelotones: s.pelotones, teachers: [],
    })),
  }));
}

export async function fetchPublicSchedule(today: string = todayAR()): Promise<PublicSchedule> {
  const { data, error } = await supabase.rpc("get_public_class_schedule" as any);
  if (error) return referenceSchedule(today); // RPC pendiente o inaccesible: referencia fechada, nunca datos inventados
  return { source: "live", sedes: rowsToSchedule((data ?? []) as PublicScheduleRow[]) };
}
