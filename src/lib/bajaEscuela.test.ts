import { describe, expect, it } from "vitest";
import { bajaProgramada, bajaResultadoAdmin } from "./bajaEscuela";
import { buildBajaEmail } from "../../supabase/functions/process-baja-confirmacion/mail";

describe("baja de la escuela con cobertura paga", () => {
  const prog = { estado: "programada", cobertura_hasta: "2026-12-31", efectiva_desde: "2027-01-01" };
  it("lee las fechas literales de una baja programada", () => {
    expect(bajaProgramada(prog)).toEqual({ hasta: "31/12/26", desde: "01/01/27" });
    expect(bajaProgramada({ estado: "confirmada", cobertura_hasta: "2026-12-31", efectiva_desde: "2027-01-01" })).toBeNull();
    expect(bajaProgramada({ estado: "programada" })).toBeNull();
    expect(bajaProgramada(null)).toBeNull();
  });
  it("administración no ve una baja efectiva antes de tiempo", () => {
    expect(bajaResultadoAdmin(prog)).toContain("hasta el 31/12/26 inclusive");
    expect(bajaResultadoAdmin(prog)).not.toContain("inactivo");
    expect(bajaResultadoAdmin({ estado: "confirmada" })).toContain("inactivo");
  });
  it("el mail de baja programada da las dos fechas y no la anuncia como efectiva", () => {
    const m = buildBajaEmail({ nombre: "Ana", programada: { hasta: "2026-12-31", desde: "2027-01-01" } });
    expect(m.subject).toBe("Tu baja quedó aprobada");
    expect(m.html).toContain("hasta el 31/12/2026 inclusive");
    expect(m.html).toContain("01/01/2027");
    expect(m.html).not.toContain("ya está procesada");
    expect(m.label).toBe("baja_programada");
  });
  it("el mail de baja inmediata no inventa fechas", () => {
    const m = buildBajaEmail({ nombre: null, programada: null });
    expect(m.subject).toBe("Tu baja fue procesada");
    expect(m.html).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(m.label).toBe("baja_confirmada");
  });
});
