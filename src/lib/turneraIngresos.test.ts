import { describe, expect, it } from "vitest";
import { decideVinculo, estadoGrupo, isMissingRpc, origenOf, planSignal, summarize } from "./turneraIngresos";

describe("ingresos · origen y estados", () => {
  it("atribuye solo por utm_source exacto", () => {
    expect(origenOf("https://reybaud-app.com/reservar/clase-evaluatoria?utm_source=encuesta&utm_medium=ingreso")).toBe("encuesta");
    expect(origenOf("https://reybaud-app.com/reservar/clase-evaluatoria?x=1&utm_source=WhatsApp#a")).toBe("whatsapp");
    expect(origenOf("https://reybaud-app.com/reservar/clase-evaluatoria?utm_source=encuesta2")).toBe("sin_atribuir");
    expect(origenOf("https://reybaud-app.com/reservar/encuesta")).toBe("sin_atribuir");
    expect(origenOf(null)).toBe("sin_atribuir");
  });
  it("no confunde reserva, cancelación, ausencia y clase realizada", () => {
    expect(["reservada", "programada", "realizada", "cancelada_por_alumno", "cancelada_por_admin", "ausente_alumno", "x", null].map(estadoGrupo))
      .toEqual(["reservada", "reservada", "realizada", "cancelada", "cancelada", "ausente", "otro", "otro"]);
    const r = summarize([
      { origen: "encuesta", estado_operativo: "reservada" }, { origen: "encuesta", estado_operativo: "cancelada_por_alumno" },
      { origen: "whatsapp", estado_operativo: "realizada" },
    ]);
    expect(r.encuesta).toMatchObject({ total: 2, reservada: 1, cancelada: 1, realizada: 0 });
    expect(r.whatsapp).toMatchObject({ total: 1, realizada: 1 });
    expect(r.sin_atribuir.total).toBe(0);
  });
});

describe("ingresos · cruce con fichas", () => {
  const none = { explicitId: null, explicitVigente: false, emailIds: [], phoneIds: [] };
  it("explícito solo si la ficha vinculada sigue vigente; una fusionada va a revisar", () => {
    expect(decideVinculo({ ...none, explicitId: "a", explicitVigente: true })).toEqual({ tipo: "explicito", alumnoId: "a" });
    expect(decideVinculo({ ...none, explicitId: "a" })).toEqual({ tipo: "revisar", alumnoId: null });
  });
  it("sugiere solo con email y teléfono únicos que apuntan a la misma ficha", () => {
    expect(decideVinculo({ ...none, emailIds: ["a"], phoneIds: ["a"] })).toEqual({ tipo: "sugerido", alumnoId: "a" });
    for (const i of [{ emailIds: ["a"], phoneIds: [] }, { emailIds: [], phoneIds: ["a"] }, { emailIds: ["a"], phoneIds: ["b"] }, { emailIds: ["a", "b"], phoneIds: ["a"] }])
      expect(decideVinculo({ ...none, ...i })).toEqual({ tipo: "revisar", alumnoId: null });
    expect(decideVinculo(none)).toEqual({ tipo: "sin_vinculo", alumnoId: null });
  });
  it("separa plan previo del primer registro posterior por created_at", () => {
    const subs = [{ created_at: "2026-12-20T10:00:00Z", n: "c" }, { created_at: "2026-11-01T10:00:00Z", n: "a" }, { created_at: "2026-12-12T10:00:00Z", n: "b" }];
    expect(planSignal("2026-12-10T12:00:00Z", subs)).toMatchObject({ previo: true, primerPosterior: { n: "b" } });
    expect(planSignal("2026-10-01T00:00:00Z", subs)).toMatchObject({ previo: false, primerPosterior: { n: "a" } });
    expect(planSignal("2027-01-01T00:00:00Z", subs)).toEqual({ previo: true, primerPosterior: null });
  });
  it("reconoce la función todavía no instalada y no otros errores", () => {
    expect(isMissingRpc({ code: "PGRST202" })).toBe(true);
    expect(isMissingRpc({ code: "42501", message: "Solo administración" })).toBe(false);
    expect(isMissingRpc(null)).toBe(false);
  });
});
