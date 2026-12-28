import { Workbook } from "exceljs";
import { describe, expect, it } from "vitest";
import { buildGroupBenefitWorkbook } from "./groupBenefitReport";
import type { GroupAdminData, GroupEntry } from "./groupBenefits";

const entry = (status: GroupEntry["status"], nombre: string): GroupEntry => ({
  id: "interno-" + nombre, nombre, apellido: "Prueba", email: nombre + "@example.invalid",
  distance: "120 km", reference: "00042", created_at: "2027-01-01", version: 1, status,
});
const sample: GroupAdminData = {
  event_title: "Carrera de prueba", event_date: "2027-02-15",
  rules: { status: "activo", valid_from: "2027-01-01", valid_until: "2027-02-05", paid_per_block: 2,
    spots_per_block: 1, staff_reserved: 1, granted: 0, draw_open: false, conditions: "", version: 1 },
  entries: [
    entry("pendiente", "Pendiente"), entry("sorteo", "Sorteante"), entry("rechazada", "Rechazada"),
    entry("validada", "Una"), { ...entry("validada", "Otra"), reference: "=1+1" },
  ],
};

describe("Reporte de inscripciones para la organización", () => {
  it("genera un Excel legible con los datos mínimos, sin fórmulas ni correos", async () => {
    const buffer = await buildGroupBenefitWorkbook(sample).xlsx.writeBuffer();
    const result = new Workbook();
    await result.xlsx.load(buffer);
    expect(result.worksheets).toHaveLength(1);
    const sheet = result.worksheets[0];
    expect(sheet.rowCount).toBe(8);
    expect(sheet.getCell("A1").value).toContain("Carrera de prueba");
    expect(sheet.getCell("A2").value).toContain("15/02/2027");
    expect(sheet.getCell("A5").value).toContain("Por confirmar: 1");
    expect(sheet.getCell("E7").value).toBe("00042");
    expect(sheet.getCell("E8").value).toBe("=1+1");
    expect(sheet.getCell("E8").formula).toBeUndefined();
    expect(JSON.stringify(sheet.getSheetValues())).not.toMatch(/@|interno-|Rechazada|Sorteante|Pendiente/);
  });

  it("permite agregar pendientes identificadas y correos sin contar nuevos liberados ni incluir el sorteo", () => {
    const data = { ...sample, entries: [...sample.entries, entry("pendiente", "Segunda")] };
    const sheet = buildGroupBenefitWorkbook(data, { includePending: true, includeEmail: true }).worksheets[0];
    expect(sheet.rowCount).toBe(10);
    expect(sheet.getCell("A3").value).toContain("Pendientes de validar (sin sumar): 2");
    expect(sheet.getCell("A5").value).toContain("Por confirmar: 1");
    expect(sheet.getCell("F9").value).toBe("Por validar");
    expect(sheet.getCell("G9").value).toBe("Pendiente@example.invalid");
    expect(JSON.stringify(sheet.getSheetValues())).not.toMatch(/interno-|Rechazada|Sorteante/);
  });

  it("impide generar un reporte sin corredores", () => {
    expect(() => buildGroupBenefitWorkbook({ ...sample, entries: [entry("sorteo", "Sorteante")] })).toThrow(/No hay inscripciones/);
  });
});
