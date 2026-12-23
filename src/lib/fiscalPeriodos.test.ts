import { describe, expect, it } from "vitest";
import { anioFiscal, formatArsCentavos, formatFechaFiscal, rangoFiscal } from "./fiscalPeriodos";

const plain = (s: string) => s.replace(/\s/g, " ");

describe("fiscalPeriodos", () => {
  it("muestra siempre centavos en pesos", () => {
    expect(plain(formatArsCentavos(44619892.6))).toBe("$ 44.619.892,60");
    expect(plain(formatArsCentavos(20886153))).toBe("$ 20.886.153,00");
    expect(plain(formatArsCentavos(null))).toBe("$ 0,00");
  });
  it("formatea fechas literales sin corrimiento", () => {
    expect(formatFechaFiscal("2026-01-01")).toBe("01/01/2026");
    expect(formatFechaFiscal(null)).toBe("—");
    expect(rangoFiscal("2025-12-24", "2026-12-23")).toBe("24/12/2025 al 23/12/2026");
    expect(anioFiscal("2026-01-01")).toBe("2026");
  });
});
