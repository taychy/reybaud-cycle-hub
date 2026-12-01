// Horarios de clases de diciembre 2026, por sede.
// Datos estáticos de solo lectura: esta capa no escribe en la base ni marca asistencia.

export type ClassDay =
  | "Lunes"
  | "Martes"
  | "Miércoles"
  | "Jueves"
  | "Viernes"
  | "Sábado"
  | "Domingo";

export interface ClassSlot {
  /** Días en los que se dicta el bloque. */
  days: ClassDay[];
  /** Rango horario, formato HH:MM–HH:MM. */
  time: string;
  /** Pelotones o propuesta del bloque. */
  pelotones: string[];
  /** Profesores referentes del bloque. */
  teachers: string[];
}

export interface SedeSchedule {
  sede: string;
  slots: ClassSlot[];
}

/** Rótulo aprobado para la grilla de horarios. */
export const CLASS_SCHEDULE_LABEL = "Horarios de diciembre · Profesores referentes";

/** Orden de la semana usado por la grilla (lunes primero). */
export const CLASS_DAYS: ClassDay[] = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

export const DECEMBER_2026_SCHEDULE: SedeSchedule[] = [
  {
    sede: "KDT",
    slots: [
      {
        days: ["Martes", "Jueves"],
        time: "08:30–10:00",
        pelotones: ["G1", "G2", "G3"],
        teachers: ["Daniel"],
      },
      {
        days: ["Martes", "Jueves"],
        time: "18:30–20:00",
        pelotones: ["G1", "G2", "G3"],
        teachers: ["Chapu"],
      },
      {
        days: ["Miércoles"],
        time: "18:30–20:00",
        pelotones: ["G1", "G2", "G3"],
        teachers: ["Claudio", "Daniel"],
      },
      {
        days: ["Sábado"],
        time: "09:00–11:00",
        pelotones: ["G1", "G2", "G3"],
        teachers: ["Claudio", "Chapu", "Dani", "Daniel"],
      },
      {
        days: ["Sábado"],
        time: "11:00–12:30",
        pelotones: ["G4", "Inicial"],
        teachers: ["Dani", "Daniel"],
      },
      {
        days: ["Sábado"],
        time: "11:30–13:00",
        pelotones: ["Formación"],
        teachers: ["Chapu", "Dani"],
      },
    ],
  },
  {
    sede: "Parque Sarmiento",
    slots: [
      {
        days: ["Lunes"],
        time: "18:00–19:30",
        pelotones: ["G3", "G4"],
        teachers: ["Daniel"],
      },
      {
        days: ["Jueves"],
        time: "10:30–12:00",
        pelotones: ["G3", "G4"],
        teachers: ["Tay"],
      },
      {
        days: ["Sábado"],
        time: "11:30–13:00",
        pelotones: ["Formación"],
        teachers: ["Tay", "Jack"],
      },
    ],
  },
  {
    sede: "Villa Nueva",
    slots: [
      {
        days: ["Martes", "Jueves"],
        time: "08:00–10:00",
        pelotones: ["G1", "G2", "G3"],
        teachers: ["Juan Da Ruos"],
      },
    ],
  },
];

/**
 * Agrupa los bloques de una sede por día, en orden de semana y con el
 * horario más temprano primero. Los días sin clases no se devuelven.
 */
export function slotsByDay(schedule: SedeSchedule): { day: ClassDay; slots: ClassSlot[] }[] {
  return CLASS_DAYS.map((day) => ({
    day,
    slots: schedule.slots
      .filter((slot) => slot.days.includes(day))
      .sort((a, b) => a.time.localeCompare(b.time)),
  })).filter((group) => group.slots.length > 0);
}

/** "G1 · G2 · G3" */
export function formatPelotones(pelotones: string[]): string {
  return pelotones.join(" · ");
}

/** "Claudio, Chapu, Dani y Daniel" */
export function formatTeachers(teachers: string[]): string {
  if (teachers.length === 0) return "";
  if (teachers.length === 1) return teachers[0];
  return `${teachers.slice(0, -1).join(", ")} y ${teachers[teachers.length - 1]}`;
}

/** Días del bloque en texto corto: "Mar y Jue" | "Sáb". */
export function formatDays(days: ClassDay[]): string {
  const short: Record<ClassDay, string> = {
    Lunes: "Lun",
    Martes: "Mar",
    Miércoles: "Mié",
    Jueves: "Jue",
    Viernes: "Vie",
    Sábado: "Sáb",
    Domingo: "Dom",
  };
  return days.map((d) => short[d]).join(" y ");
}
