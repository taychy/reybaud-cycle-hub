// Horario regular público, compartido por /conecta e /ingreso.
// Fuente: RPC `get_public_class_schedule` (drizzle/migrations/0179_get_public_class_schedule.sql, próximos
// 14 días). Si no responde se usa la grilla de referencia de diciembre, válida solo hasta REFERENCE_VALID_UNTIL.
// Nunca simula disponibilidad: sin datos, la pantalla deriva al equipo.
import { supabase } from "@/integrations/supabase/client";
import { CLASS_DAYS, type ClassDay, type SedeSchedule } from "@/lib/classSchedules";
import { todayAR } from "@/lib/scheduledTariff";

export const REFERENCE_VALID_UNTIL = "2026-12-31";
export const REFERENCE_LABEL = "Horarios de referencia de diciembre";
const DOW: ClassDay[] = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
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

const hhmm = (t: string) => String(t ?? "").slice(0, 5);
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)); };
const addDays = (d: string, n: number) => new Date(utc(d).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** La grilla y los turnos se evalúan sobre los próximos 14 días de Buenos Aires, igual que la RPC. */
export const SCHEDULE_WINDOW_DAYS = 14;
const windowEnd = (today: string) => addDays(today, SCHEDULE_WINDOW_DAYS - 1);

/**
 * Cierres fechados (fecha literal de Buenos Aires). 25/12/2026 y 01/01/2027: sin actividad en ninguna sede. 24 y 31/12/2026: solo
 * Villa Nueva. Enero 2027: KDT y Parque Sarmiento de lunes a viernes solo desde las 17:00; sábados y
 * Villa Nueva, normales.
 */
export function isClosed(sede: string, date: string, horaInicio: string): boolean {
  if (date === "2026-12-25" || date === "2027-01-01") return true;
  const villaNueva = /villa[\s_]*nueva/i.test(sede);
  if (date === "2026-12-24" || date === "2026-12-31") return !villaNueva;
  if (date >= "2027-01-01" && date <= "2027-01-31" && /kdt|sarmiento|parque/i.test(sede)) {
    const dow = utc(date).getUTCDay();
    return dow >= 1 && dow <= 5 && hhmm(horaInicio) < "17:00";
  }
  return false;
}

/** Hay al menos una fecha sin cierre para ese día de la semana (0 = domingo) entre `today` y `until`. */
export function hasOpenDate(sede: string, diaSemana: number, horaInicio: string, today: string, until: string = windowEnd(today)): boolean {
  for (let d = today; d <= until; d = addDays(d, 1))
    if (utc(d).getUTCDay() === diaSemana && !isClosed(sede, d, horaInicio)) return true;
  return false;
}

/** Quita de una grilla los días que no tienen ninguna fecha con clase en el período. */
export function applyClosures(sedes: SedeSchedule[], today: string, until: string = windowEnd(today)): SedeSchedule[] {
  return sedes.map((s) => ({
    ...s,
    slots: s.slots.map((sl) => ({ ...sl, days: sl.days.filter((d) => hasOpenDate(s.sede, DOW.indexOf(d), sl.time, today, until)) })).filter((sl) => sl.days.length),
  })).filter((s) => s.slots.length);
}

/** Avisos de cierre vigentes para el período que se muestra. Nunca incluye fechas ya pasadas. */
export function closureNotices(today: string, source: PublicSchedule["source"]): string[] {
  if (source === "none") return [];
  const until = windowEnd(today);
  const out: string[] = [];
  const visperas = ["2026-12-24", "2026-12-31"].filter((d) => d >= today && d <= until).map((d) => d.slice(8));
  if (visperas.length) out.push(`${visperas.join(" y ")}/12: solo hay actividad en Villa Nueva.`);
  if (today <= "2026-12-25" && until >= "2026-12-25") out.push("25/12: sin actividad en ninguna sede.");
  if (today <= "2027-01-01" && until >= "2027-01-01") out.push("01/01: feriado, sin actividad en ninguna sede.");
  if (source === "reference" && today >= "2026-12-18" && today <= REFERENCE_VALID_UNTIL) out.push("KDT y Parque Sarmiento: no quedan jueves con clase en diciembre.");
  if (until >= "2027-01-01" && today <= "2027-01-31") out.push("Enero 2027: KDT y Parque Sarmiento, de lunes a viernes solo desde las 17:00. Sábados y Villa Nueva, horario normal.");
  return out;
}

export function referenceSchedule(today: string): PublicSchedule {
  if (today > REFERENCE_VALID_UNTIL) return { source: "none", sedes: [] };
  const until = windowEnd(today) < REFERENCE_VALID_UNTIL ? windowEnd(today) : REFERENCE_VALID_UNTIL;
  return { source: "reference", sedes: applyClosures(PUBLIC_REFERENCE_SCHEDULE, today, until) };
}

export interface PublicScheduleRow { sede: string; dia_semana: number; hora_inicio: string; hora_fin: string; grupos: string[] | null }
const isClosedProgram = (g: string) => /formaci/i.test(g);
/** Parque Sarmiento solo ofrece G3, G4 e Inicial: de su grilla nunca se publican G1 ni G2. */
export const PARQUE_GROUPS = ["G3", "G4", "Inicial"];
const notOffered = (sede: string, g: string) => /sarmiento/i.test(sede) && /^g[12]$/i.test(g);

/** Filas de la RPC (0 = domingo) → grilla por sede, uniendo días que comparten franja y grupos. */
export function rowsToSchedule(rows: PublicScheduleRow[]): SedeSchedule[] {
  const bySede = new Map<string, Map<string, { days: Set<ClassDay>; time: string; pelotones: string[] }>>();
  for (const r of rows ?? []) {
    const day = DOW[r.dia_semana];
    const grupos = Array.from(new Set((r.grupos ?? []).map((g) => g.trim()).filter((g) => g && !isClosedProgram(g) && !notOffered(r.sede ?? "", g)))).sort();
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
