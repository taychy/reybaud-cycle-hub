import { describe, expect, it } from "vitest";
import { mostrarPausaEnBajaEnRevision, isPausaOfertaToken, pagarCuotaPath, pausaOfertaBloqueoCopy, pausaOfertaUrl } from "./pausaOferta";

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

describe("Pausa como alternativa a la baja", () => {
  it("textos exactos con mes y precio vigentes, y mes literal sin zona horaria", async () => {
    const m = await import("./pausaOferta");
    expect(m.mesPausa("2027-01-01")).toBe("enero");
    expect(m.mesPausa("2026-12-01")).toBe("diciembre");
    expect(m.pausaAlternativaCopy("enero", "$ 36.750")).toBe("Pausá enero por $ 36.750. Conservás tu lugar y tus grupos, sin clases ese mes.");
    expect(m.pausaReemplazoCopy("enero", "$ 36.750")).toBe("Al aceptar, reemplazás tu baja por la pausa de enero y queda una cuota de $ 36.750 para pagar.");
  });
  it("solo se ofrece si el servidor la da por disponible", async () => {
    const { pausaAlternativaElegible } = await import("./pausaOferta");
    const base = { ok: true, periodo_inicio: "2027-01-01", periodo_fin: "2027-01-31", precio: 36750 };
    expect(pausaAlternativaElegible({ ...base, oferta_estado: "disponible" })).toBe(true);
    expect(pausaAlternativaElegible({ ...base, oferta_estado: "pendiente_pago" })).toBe(true);
    for (const e of ["bloqueada", "vencida", "pagada", "en_verificacion", "no_disponible"] as const) {
      expect(pausaAlternativaElegible({ ...base, oferta_estado: e })).toBe(false);
    }
    expect(pausaAlternativaElegible({ ok: true, oferta_estado: "disponible" })).toBe(false);
    expect(pausaAlternativaElegible(null)).toBe(false);
  });
});

describe("Pausa en solicitudes en revisión", () => {
  it("no presenta cobro en solicitudes viejas o sin fecha", () => {
    for (const fecha of ["2026-07-25T12:00:00Z", undefined, "sin fecha", "2027-01-03T10:00:00Z"]) {
      expect(mostrarPausaEnBajaEnRevision(fecha, "2026-12-30")).toBe(false);
    }
  });
  it("toma el mes de la escuela al cruzar de año", () => {
    expect(mostrarPausaEnBajaEnRevision("2027-01-01T02:00:00Z", "2026-12-31")).toBe(true);
    expect(mostrarPausaEnBajaEnRevision("2027-01-01T02:00:00Z", "2027-01-01")).toBe(false);
    expect(mostrarPausaEnBajaEnRevision("2027-01-01T03:00:00Z", "2027-01-01")).toBe(true);
  });
});
