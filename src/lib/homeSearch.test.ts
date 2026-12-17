import { describe, expect, it } from "vitest";
import {
  formatEventDate, matchModules, normalizeSearch, searchEvents, searchProducts, visibleModules,
  type HomeSearchContext, type HomeSearchEvent,
} from "./homeSearch";

const full: HomeSearchContext = { canViewEvents: true, canViewProgress: true, canViewBenefits: true, formationOnSale: true, formationNames: ["Programa de Formación Inicial 2027/1"] };
const restricted: HomeSearchContext = { canViewEvents: false, canViewProgress: false, formationOnSale: false };
const ids = (ctx: HomeSearchContext, q?: string) => (q ? matchModules(q, ctx) : visibleModules(ctx)).map((m) => m.id);

const events: HomeSearchEvent[] = [
  { id: "1", title: "Training Camp San Luis", type: "camp", date: "2027-01-10", end_date: "2027-01-15", location: "Potrero de los Funes", estado_publicacion: "publicado" },
  { id: "2", title: "Gran Fondo Punta del Este", type: "carrera", date: "2027-01-10", end_date: null, location: "Uruguay", estado_publicacion: "publicado" },
  { id: "3", title: "Gran Fondo Viejo", type: "carrera", date: "2026-03-01", end_date: null, location: null, estado_publicacion: "publicado" },
];
const today = "2026-12-08";

describe("homeSearch", () => {
  it("ignora tildes, mayúsculas y signos", () => {
    expect(normalizeSearch("  FORMACIÓN   Inicial! ")).toBe("formacion inicial");
    expect(searchEvents(events, "san luís", { today }).map((e) => e.id)).toEqual(["1"]);
    expect(searchEvents(events, "PUNTA DEL ESTE", { today }).map((e) => e.id)).toEqual(["2"]);
  });

  it("no ofrece Eventos, Carreras, Training Camps ni Progreso sin el permiso del panel", () => {
    expect(ids(full)).toEqual(expect.arrayContaining(["eventos", "carreras", "camps", "progreso", "formacion"]));
    const r = ids(restricted);
    for (const id of ["eventos", "carreras", "camps", "progreso", "formacion"]) expect(r).not.toContain(id);
    expect(r).toEqual(expect.arrayContaining(["horarios", "entrenamientos", "cuenta", "tienda"]));
    expect(r).not.toContain("beneficios");
    expect(ids(restricted, "progreso")).toEqual([]);
    expect(ids(restricted, "carreras")).toEqual([]);
  });

  it("Formación solo aparece si hay un programa en venta", () => {
    expect(ids(full, "formación")).toContain("formacion");
    expect(ids(full, "inicial 2027")).toEqual(["formacion"]);
    expect(ids({ ...full, formationOnSale: false }, "formacion")).toEqual([]);
  });

  it("encuentra accesos por sinónimos", () => {
    expect(ids(full, "cupones")).toEqual(["beneficios"]);
    expect(ids(full, "mensualidad")).toEqual(["cuenta"]);
    expect(ids(full, "profesores")).toEqual(["horarios"]);
    expect(ids(full, "uci")).toEqual(["mundial"]);
  });

  it("solo devuelve eventos vigentes y respeta categoría y límite", () => {
    expect(searchEvents(events, "gran fondo", { today }).map((e) => e.id)).toEqual(["2"]);
    expect(searchEvents(events, "", { today })).toEqual([]);
    expect(searchEvents(events, "", { today, category: "carreras" }).map((e) => e.id)).toEqual(["2"]);
    expect(searchEvents(events, "", { today, category: "camps" }).map((e) => e.id)).toEqual(["1"]);
    expect(searchEvents(events, "luis", { today, category: "carreras" })).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => ({ ...events[1], id: `x${i}` }));
    expect(searchEvents(many, "punta", { today })).toHaveLength(5);
  });

  it("busca productos por nombre o marca y limita", () => {
    const products = [{ id: "a", name: "Jersey Reybaud", marca: "Santini" }, { id: "b", name: "Casco", marca: "Scott" }];
    expect(searchProducts(products, "santini").map((p) => p.id)).toEqual(["a"]);
    expect(searchProducts(products, "CÁSCO").map((p) => p.id)).toEqual(["b"]);
    expect(searchProducts(products, "")).toEqual([]);
  });

  it("formatea fechas de forma literal", () => {
    expect(formatEventDate("2027-01-10")).toBe("10 ene 2027");
    expect(formatEventDate(null)).toBe("");
  });
});

describe("acceso a beneficios en el buscador", () => {
  it("solo aparece con acceso confirmado por el servidor; sin dato se oculta", () => {
    expect(ids(full)).toContain("beneficios");
    expect(ids({ ...full, canViewBenefits: false })).not.toContain("beneficios");
    expect(ids({ ...full, canViewBenefits: undefined })).not.toContain("beneficios");
    expect(ids({ ...full, canViewBenefits: false }, "cupones")).toEqual([]);
  });
});
