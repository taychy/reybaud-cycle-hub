import { describe, it, expect } from "vitest";
import { formatPeriodoPausa, formatDiaPausa, pausaBloqueoCopy, isPausaProgramada } from "./pausaProgramada";

describe("pausaProgramada", () => {
  it("muestra el mes completo sin corrimiento de fechas", () => {
    expect(formatPeriodoPausa("2027-01-01", "2027-01-31")).toBe("1–31 de enero de 2027");
    expect(formatPeriodoPausa("2027-02-01", "2027-02-28")).toBe("1–28 de febrero de 2027");
    expect(formatPeriodoPausa("2028-02-01", "2028-02-29")).toBe("1–29 de febrero de 2028");
    expect(formatDiaPausa("2027-01-01")).toBe("1 de enero");
  });

  it("explica cada bloqueo sin sugerir acciones automáticas", () => {
    expect(pausaBloqueoCopy("cuota_existente", "Grupal 2x")).toContain("Grupal 2x");
    expect(pausaBloqueoCopy("baja")).toContain("baja");
    expect(pausaBloqueoCopy("cobro_automatico")).toContain("cobro automático");
    expect(pausaBloqueoCopy("debito_externo")).toContain("sin baja verificada");
    expect(pausaBloqueoCopy("tope_dos_meses")).toContain("dos meses");
    expect(pausaBloqueoCopy("otro")).toContain("No se puede programar");
  });

  it("rotula como programada solo una pausa futura no cancelada", () => {
    const pausa = { fecha_inicio: "2027-01-01", cancelada_at: null, planes: { categoria: "pausa" } };
    expect(isPausaProgramada(pausa, "2026-12-30")).toBe(true);
    expect(isPausaProgramada(pausa, "2027-01-01")).toBe(false);
    expect(isPausaProgramada({ ...pausa, cancelada_at: "2026-12-30T10:00:00Z" }, "2026-12-30")).toBe(false);
    expect(isPausaProgramada({ ...pausa, planes: { categoria: "grupal" } }, "2026-12-30")).toBe(false);
  });
});
