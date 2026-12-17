import { describe, expect, it } from "vitest";
import { estadosPermitidos, pendientesPorPrioridad, progresoEquip, type EquipItem } from "./equipamiento";

const it_ = (id: string, prioridad: EquipItem["prioridad"], etapa = 1, obligatorio = false): EquipItem =>
  ({ id, etapa, orden: 1, nombre: id, prioridad, descripcion: "", marcas: [], obligatorio });
const items = [it_("casco", "alta", 1, true), it_("jersey", "media"), it_("gps", "opcional", 4), it_("camara", "alta", 2)];

describe("Mi equipamiento", () => {
  it("el progreso excluye lo que no aplica", () => {
    expect(progresoEquip(items, { casco: "tengo", gps: "no_aplica" })).toEqual({ tengo: 1, total: 3, pct: 33 });
    expect(progresoEquip(items, { casco: "no_aplica", jersey: "no_aplica", gps: "no_aplica", camara: "no_aplica" }).pct).toBe(0);
  });
  it("sin respuesta cuenta como pendiente y los pendientes se ordenan por prioridad", () => {
    expect(pendientesPorPrioridad(items, { jersey: "tengo" }).map((i) => i.id)).toEqual(["casco", "camara", "gps"]);
  });
  it("el casco obligatorio no admite «no aplica»", () => {
    expect(estadosPermitidos(items[0])).toEqual(["tengo", "pendiente"]);
    expect(estadosPermitidos(items[1])).toContain("no_aplica");
  });
});
