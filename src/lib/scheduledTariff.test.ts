import { describe, it, expect } from "vitest";
import { todayAR, firstOfNextMonth, nextScheduledByPlan, priceUnit, isInternalCatalogPlan } from "./scheduledTariff";

describe("scheduledTariff", () => {
  it("fecha AR: 30/11 02:00 UTC sigue siendo 29/11 en Argentina", () => {
    expect(todayAR(new Date("2026-11-30T02:00:00Z"))).toBe("2026-11-29");
  });
  it("mes siguiente", () => {
    expect(firstOfNextMonth("2026-11-29")).toBe("2026-12-01");
    expect(firstOfNextMonth("2026-12-05")).toBe("2027-01-01");
  });
  it("29/11 muestra la tarifa del 01/12 como programada", () => {
    const r = nextScheduledByPlan([{ plan_id: "p", precio_nuevo: 73590, fecha_vigencia: "2026-12-01", programado: true }], "2026-11-29");
    expect(r.p).toEqual({ precio: 73590, fecha: "2026-12-01" });
  });
  it("desde 01/12 ya no se presenta como futura", () => {
    expect(nextScheduledByPlan([{ plan_id: "p", precio_nuevo: 1, fecha_vigencia: "2026-12-01", programado: true }], "2026-12-01")).toEqual({});
  });
  it("ignora cambios no programados", () => {
    expect(nextScheduledByPlan([{ plan_id: "p", precio_nuevo: 1, fecha_vigencia: "2027-01-01", programado: false }], "2026-11-29")).toEqual({});
  });
  it("unidades y planes internos", () => {
    expect(priceUnit({ frecuencia: "personalizada" })).toBe("por clase / sesión");
    expect(priceUnit({ tipo_consumo: "bono", frecuencia: "x" })).toBe("por clase / sesión");
    expect(priceUnit({ frecuencia: "mensual" })).toBe("/mes");
    expect(isInternalCatalogPlan({ nombre: "Plan test" })).toBe(true);
    expect(isInternalCatalogPlan({ nombre: "Plan reducido 50%", categoria: "pausa" })).toBe(true);
    expect(isInternalCatalogPlan({ nombre: "Grupal 1x por semana", categoria: "grupal" })).toBe(false);
  });
});
