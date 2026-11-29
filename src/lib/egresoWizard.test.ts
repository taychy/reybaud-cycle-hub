import { describe, it, expect } from "vitest";
import { proposeEgreso, recipientKey, isAnswerComplete, learn, categoriaSimplificada, CATEGORIAS_EGRESO, type ProposalCtx } from "./egresoWizard";
import { getMpMovementDetail } from "./mpMovementDetails";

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
    expect(p.answer).toEqual({ tipo: "gasto", categoria: "Locales y servicios", subcategoria: "Servicios", unidad: "escuela" });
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
  it("ocho categorías nuevas y aliases históricos sin reinterpretar medios de pago", () => {
    expect(CATEGORIAS_EGRESO).toHaveLength(8);
    expect(categoriaSimplificada("Vehiculo")).toEqual({ categoria: "Vehículos y traslados", subcategoria: null });
    expect(categoriaSimplificada("Vehículo")?.categoria).toBe("Vehículos y traslados");
    expect(categoriaSimplificada("Profesores / Liquidaciones")?.categoria).toBe("Sueldos y profesionales");
    for (const categoria of ["Otros", "Personal", "Extras", "MP - Egresos", "Tarjetas", "Por categorizar", "Inversiones", "Devoluciones"])
      expect(categoriaSimplificada(categoria)).toBeNull();
  });
  it("peaje MP sin destinatario con historial homogéneo: muestra rubro y subcategoría", () => {
    const mp = { raw: { point_of_interaction: { business_info: { branch: "Transport - Tolls paygo" } }, collector: { id: 632306028 } }, description: null };
    const det = getMpMovementDetail(mp);
    expect(det.contraparte).toBeNull();
    expect(det.operacion).toBe("Peajes / transporte");
    const key = recipientKey("632306028", det.contraparte)!;
    const historial = Array.from({ length: 7 }, () => ({ key, categoria: "Vehiculo", unidad: "compartido" }));
    const p = proposeEgreso({ ...mov, operacion: det.operacion }, key, det.contraparte, { ...base, historial });
    expect(p.answer).toEqual({ tipo: "gasto", categoria: "Vehículos y traslados", subcategoria: "Peajes", unidad: "compartido" });
    expect(p.confianza).toBe("alta");
  });
  it("peaje sin historial propone rubro, pero no inventa unidad ni permite avanzar", () => {
    const p = proposeEgreso({ ...mov, operacion: "Peajes / transporte" }, null, null, base);
    expect(p.answer).toEqual({ tipo: "gasto", categoria: "Vehículos y traslados", subcategoria: "Peajes", unidad: null });
    expect(p.confianza).toBe("media");
    expect(isAnswerComplete(p.answer)).toBe(false);
  });
  it("historial con unidad distinta no presume que es compartido", () => {
    const key = "id:1";
    const p = proposeEgreso(mov, key, null, { ...base, historial: [
      { key, categoria: "Vehiculo", unidad: "escuela" },
      { key, categoria: "Vehículo", unidad: "personal" },
    ] });
    expect(p.answer?.unidad).toBeNull();
    expect(p.confianza).toBe("media");
  });
  it("si MP dice peaje y el historial dice sueldos, exige revisión", () => {
    const key = "id:1";
    const p = proposeEgreso({ ...mov, operacion: "Peajes / transporte" }, key, null, { ...base, historial: [
      { key, categoria: "Sueldos", unidad: "escuela" },
      { key, categoria: "Sueldos", unidad: "escuela" },
    ] });
    expect(p.confianza).toBe("baja");
    expect(p.answer?.unidad).toBeNull();
    expect(isAnswerComplete(p.answer)).toBe(false);
  });
  it("aprendizaje de sesión no guarda obligaciones ni posponer", () => {
    expect(learn({}, "k", { tipo: "obligacion", ejecucionId: "e", periodo: "2026-11" })).toEqual({});
    expect(learn({}, "k", { tipo: "posponer" })).toEqual({});
    expect(learn({}, "k", { tipo: "devolucion" })).toEqual({});
    expect(learn({}, "k", { tipo: "transferencia_propia" })).toEqual({});
    const s = learn({}, "k", { tipo: "gasto", categoria: "Servicios", unidad: "escuela" });
    expect(proposeEgreso({ id: "m2", fecha: "2026-11-01" }, "k", "x", { ...base, session: s }).confianza).toBe("alta");
  });
  it("respuesta incompleta no avanza", () => {
    expect(isAnswerComplete({ tipo: "obligacion", ejecucionId: "e" })).toBe(false);
    expect(isAnswerComplete({ tipo: "gasto", categoria: "X" })).toBe(false);
    expect(isAnswerComplete({ tipo: "transferencia_propia" })).toBe(true);
  });
});
