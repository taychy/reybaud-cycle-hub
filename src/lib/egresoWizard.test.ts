import { describe, it, expect } from "vitest";
import { proposeEgreso, recipientKey, isAnswerComplete, learn, type ProposalCtx } from "./egresoWizard";

const base: ProposalCtx = { historial: [], session: {}, cuentasPropias: ["Reybaud Escuela"], devolucionIds: new Set(), ejecuciones: [] };
const mov = { id: "m1", fecha: "2026-11-10T12:00:00Z" };

describe("egresoWizard", () => {
  it("sin destinatario no propone nada (nunca solo monto)", () => {
    const p = proposeEgreso(mov, null, null, base);
    expect(p.answer).toBeNull();
    expect(p.confianza).toBe("baja");
  });
  it("historial consistente por destinatario da alta", () => {
    const k = recipientKey("123", "Edenor")!;
    const p = proposeEgreso(mov, k, "Edenor", { ...base, historial: [{ key: k, categoria: "Servicios", unidad: "escuela" }, { key: k, categoria: "Servicios", unidad: "escuela" }] });
    expect(p.answer).toEqual({ tipo: "gasto", categoria: "Servicios", unidad: "escuela" });
    expect(p.confianza).toBe("alta");
  });
  it("historial contradictorio baja a pregunta", () => {
    const k = "id:1";
    const p = proposeEgreso(mov, k, "X", { ...base, historial: [{ key: k, categoria: "A", unidad: "u" }, { key: k, categoria: "B", unidad: "u" }] });
    expect(p.confianza).toBe("baja");
  });
  it("detecta transferencia propia", () => {
    expect(proposeEgreso(mov, "n:x", "REYBAUD ESCUELA SRL", base).answer?.tipo).toBe("transferencia_propia");
  });
  it("obligación solo con proveedor único del mismo mes", () => {
    const ej = [{ id: "e1", mes: "2026-11", proveedor: "Edenor", concepto: "Luz", estado: "pendiente" }, { id: "e2", mes: "2026-12", proveedor: "Edenor", concepto: "Luz", estado: "pendiente" }];
    const p = proposeEgreso(mov, "n:edenor", "Edenor", { ...base, ejecuciones: ej });
    expect(p.answer).toEqual({ tipo: "obligacion", ejecucionId: "e1", periodo: "2026-11" });
  });
  it("IA nunca supera confianza baja", () => {
    expect(proposeEgreso(mov, null, null, { ...base, ai: { tipo: "nuevo", categoria: "Otros" } }).confianza).toBe("baja");
  });
  it("aprendizaje de sesión no guarda obligaciones ni posponer", () => {
    expect(learn({}, "k", { tipo: "obligacion", ejecucionId: "e", periodo: "2026-11" })).toEqual({});
    expect(learn({}, "k", { tipo: "posponer" })).toEqual({});
    const s = learn({}, "k", { tipo: "gasto", categoria: "Servicios", unidad: "escuela" });
    expect(proposeEgreso({ id: "m2", fecha: "2026-11-01" }, "k", "x", { ...base, session: s }).confianza).toBe("alta");
  });
  it("respuesta incompleta no avanza", () => {
    expect(isAnswerComplete({ tipo: "obligacion", ejecucionId: "e" })).toBe(false);
    expect(isAnswerComplete({ tipo: "gasto", categoria: "X" })).toBe(false);
    expect(isAnswerComplete({ tipo: "transferencia_propia" })).toBe(true);
  });
});
