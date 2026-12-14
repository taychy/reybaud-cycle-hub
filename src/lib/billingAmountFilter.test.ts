import { describe, expect, it } from "vitest";
import { amountRange, matchesAmount } from "./billingAmountFilter";

describe("Historial de facturación · filtro de monto", () => {
  it("De $0 a menos de $700.000 incluye 0 y 699999.99 y excluye 700000", () => {
    expect(matchesAmount(0, "menos_700k")).toBe(true);
    expect(matchesAmount(699999.99, "menos_700k")).toBe(true);
    expect(matchesAmount(700000, "menos_700k")).toBe(false);
  });
  it("$700.000 o más incluye 700000 y excluye 699999.99 y 0", () => {
    expect(matchesAmount(700000, "desde_700k")).toBe(true);
    expect(matchesAmount(699999.99, "desde_700k")).toBe(false);
    expect(matchesAmount(0, "desde_700k")).toBe(false);
  });
  it("Todos los montos no restringe", () => {
    expect([0, 699999.99, 700000].every((n) => matchesAmount(n, "todos"))).toBe(true);
    expect(amountRange("todos")).toEqual({});
  });
  it("los dos rangos no se pisan ni dejan huecos, y se combinan con otros filtros", () => {
    const rows = [
      { cliente: "Ana", segmento: "viajes", monto: 0 },
      { cliente: "Ana", segmento: "viajes", monto: 699999.99 },
      { cliente: "Ana", segmento: "viajes", monto: 700000 },
      { cliente: "Ana", segmento: "escuela", monto: 900000 },
      { cliente: "Beto", segmento: "viajes", monto: 800000 },
    ];
    for (const r of rows) expect(matchesAmount(r.monto, "menos_700k")).not.toBe(matchesAmount(r.monto, "desde_700k"));
    const combined = rows.filter((r) => r.cliente.includes("Ana") && r.segmento === "viajes" && matchesAmount(r.monto, "desde_700k"));
    expect(combined.map((r) => r.monto)).toEqual([700000]);
  });
});
