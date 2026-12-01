import { describe, it, expect } from "vitest";
import { isCatalogSellable } from "./programCatalogVisibility";

const day = "2026-12-01";
const prog = { nombre: "Programa Iniciación 2027/1", tipo: "programa", activo: true, visibilidad: "visible", es_programa_cerrado: false };

describe("isCatalogSellable", () => {
  it("programa con inscripción abierta: visible", () => {
    expect(isCatalogSellable({ ...prog, fecha_inicio_inscripcion: "2026-11-20", fecha_fin_inscripcion: "2026-12-15" }, day)).toBe(true);
  });
  it("programa con inscripción vencida: oculto", () => {
    expect(isCatalogSellable({ ...prog, fecha_inicio_inscripcion: "2026-10-01", fecha_fin_inscripcion: "2026-11-15" }, day)).toBe(false);
  });
  it("programa aún no abierto: oculto", () => {
    expect(isCatalogSellable({ ...prog, fecha_inicio_inscripcion: "2026-12-10", fecha_fin_inscripcion: "2026-12-30" }, day)).toBe(false);
  });
  it("cohorte con es_programa_cerrado=true e inscripción abierta: visible", () => {
    expect(isCatalogSellable({ ...prog, es_programa_cerrado: true, landing_public: true, fecha_inicio_inscripcion: "2026-11-20", fecha_fin_inscripcion: "2026-12-30" }, day)).toBe(true);
  });
  it("cohorte cerrada vencida (cierre legacy): oculta", () => {
    expect(isCatalogSellable({ ...prog, es_programa_cerrado: true, fecha_cierre_inscripcion: "2026-11-30" }, day)).toBe(false);
  });
  it("landing_public=false: oculto aun con inscripción abierta", () => {
    expect(isCatalogSellable({ ...prog, landing_public: false, fecha_fin_inscripcion: "2026-12-30" }, day)).toBe(false);
  });
  it("visibilidad oculta: oculto", () => {
    expect(isCatalogSellable({ ...prog, visibilidad: "oculto", fecha_fin_inscripcion: "2026-12-30" }, day)).toBe(false);
  });
  it("sin fechas: oculto", () => {
    expect(isCatalogSellable(prog, day)).toBe(false);
  });
  it("legacy Reducido (tipo suscripcion, sin fechas): oculto", () => {
    expect(isCatalogSellable({ nombre: "Programa de Formacion Inicial- Reducido", tipo: "suscripcion", activo: true, visibilidad: "visible" }, day)).toBe(false);
  });
  it("mensualidad regular y asesoría: visibles", () => {
    expect(isCatalogSellable({ nombre: "Grupal 1", tipo: "suscripcion", activo: true, visibilidad: "visible" }, day)).toBe(true);
    expect(isCatalogSellable({ nombre: "Asesoría Personalizada", tipo: "suscripcion", activo: true, visibilidad: "visible" }, day)).toBe(true);
  });
});
