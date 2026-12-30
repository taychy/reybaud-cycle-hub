import { describe, expect, it } from "vitest";
import { isPausaOfertaToken, pagarCuotaPath, pausaOfertaBloqueoCopy, pausaOfertaUrl } from "./pausaOferta";

describe("Enlace de la oferta de pausa", () => {
  const token = "a".repeat(64);
  it("usa el dominio de la app y la ruta del portal del alumno", () => {
    expect(pausaOfertaUrl(token)).toBe(`https://reybaud-app.com/alumno/pausa/${token}`);
  });
  it("un ID de alumno u otro texto no es un enlace válido", () => {
    expect(isPausaOfertaToken(token)).toBe(true);
    expect(isPausaOfertaToken("3f0c6f0e-6a0b-4a51-9a44-0d8f2f1d9c11")).toBe(false);
    expect(isPausaOfertaToken("")).toBe(false);
    expect(isPausaOfertaToken(undefined)).toBe(false);
  });
  it("el pago se abre sobre la cuota aceptada, en Mis planes y pagos", () => {
    expect(pagarCuotaPath("cuota-1")).toBe("/alumno/pagos?pagarCuota=cuota-1");
  });
  it("la baja y el débito automático piden revisión, nunca una sustitución automática", () => {
    expect(pausaOfertaBloqueoCopy("baja")).toContain("baja en trámite");
    expect(pausaOfertaBloqueoCopy("cobro_automatico")).toContain("cobro automático");
    expect(pausaOfertaBloqueoCopy("debito_externo")).toContain("Administración tiene que revisar");
    expect(pausaOfertaBloqueoCopy("inconsistente")).toContain("Escribinos");
  });
});
