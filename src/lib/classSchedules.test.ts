import { describe, it, expect } from "vitest";
import {
  CLASS_SCHEDULE_LABEL,
  DECEMBER_2026_SCHEDULE,
  formatDays,
  formatPelotones,
  formatTeachers,
  slotsByDay,
} from "./classSchedules";

const sede = (nombre: string) => DECEMBER_2026_SCHEDULE.find((s) => s.sede === nombre)!;

describe("horarios de diciembre 2026", () => {
  it("tiene las tres sedes, en este orden", () => {
    expect(DECEMBER_2026_SCHEDULE.map((s) => s.sede)).toEqual([
      "KDT",
      "Parque Sarmiento",
      "Villa Nueva",
    ]);
  });

  it("KDT: los seis bloques con su horario, pelotón y profes", () => {
    expect(sede("KDT").slots).toEqual([
      { days: ["Martes", "Jueves"], time: "08:30–10:00", pelotones: ["G1", "G2", "G3"], teachers: ["Daniel"] },
      { days: ["Martes", "Jueves"], time: "18:30–20:00", pelotones: ["G1", "G2", "G3"], teachers: ["Chapu"] },
      { days: ["Miércoles"], time: "18:30–20:00", pelotones: ["G1", "G2", "G3"], teachers: ["Claudio", "Daniel"] },
      { days: ["Sábado"], time: "09:00–11:00", pelotones: ["G1", "G2", "G3"], teachers: ["Claudio", "Chapu", "Dani", "Daniel"] },
      { days: ["Sábado"], time: "11:00–12:30", pelotones: ["G4", "Inicial"], teachers: ["Dani", "Daniel"] },
      { days: ["Sábado"], time: "11:30–13:00", pelotones: ["Formación"], teachers: ["Chapu", "Dani"] },
    ]);
  });

  it("Parque Sarmiento: lunes, jueves y sábado", () => {
    expect(sede("Parque Sarmiento").slots).toEqual([
      { days: ["Lunes"], time: "18:00–19:30", pelotones: ["G3", "G4"], teachers: ["Daniel"] },
      { days: ["Jueves"], time: "10:30–12:00", pelotones: ["G3", "G4"], teachers: ["Tay"] },
      { days: ["Sábado"], time: "11:30–13:00", pelotones: ["Formación"], teachers: ["Tay", "Jack"] },
    ]);
  });

  it("Villa Nueva: martes y jueves con Juan Da Ruos", () => {
    expect(sede("Villa Nueva").slots).toEqual([
      { days: ["Martes", "Jueves"], time: "08:00–10:00", pelotones: ["G1", "G2", "G3"], teachers: ["Juan Da Ruos"] },
    ]);
  });

  it("agrupa por día en orden de semana y sin días vacíos", () => {
    const dias = slotsByDay(sede("KDT")).map((g) => g.day);
    expect(dias).toEqual(["Martes", "Miércoles", "Jueves", "Sábado"]);
  });

  it("el sábado de KDT ordena los bloques del más temprano al más tarde", () => {
    const sabado = slotsByDay(sede("KDT")).find((g) => g.day === "Sábado")!;
    expect(sabado.slots.map((s) => s.time)).toEqual(["09:00–11:00", "11:00–12:30", "11:30–13:00"]);
  });

  it("el rótulo es el texto aprobado", () => {
    expect(CLASS_SCHEDULE_LABEL).toBe("Horarios de diciembre · Profesores referentes");
  });

  it("forma los textos de pelotón, profes y días", () => {
    expect(formatPelotones(["G1", "G2", "G3"])).toBe("G1 · G2 · G3");
    expect(formatTeachers(["Claudio", "Chapu", "Dani", "Daniel"])).toBe("Claudio, Chapu, Dani y Daniel");
    expect(formatTeachers(["Daniel"])).toBe("Daniel");
    expect(formatDays(["Martes", "Jueves"])).toBe("Mar y Jue");
    expect(formatDays(["Sábado"])).toBe("Sáb");
  });
});
