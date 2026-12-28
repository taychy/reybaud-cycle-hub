import { describe, expect, it } from "vitest";
import {
  agruparPruebasPorAlumno,
  esPruebaParaPreparar,
  filtrarPruebasPreparacion,
  puedeMarcarPruebaPreparada,
  pruebaPreparacionLabelData,
  type PruebaPreparacion,
} from "./pruebasPreparacion";

const alumnoId = "alumno-ficticio-pruebas";
const base = {
  tipo: "prueba",
  prueba_resultado: "pendiente",
  estado: "aprobado",
  alumno_id: alumnoId,
  alumnos: { nombre: "Alumno", apellido: "Ficticio" },
  order_id: null,
  compra_id: null,
  preorder_id: null,
};

const tresPruebas: PruebaPreparacion[] = [
  {
    ...base,
    id: "00000000-0000-4000-8000-000000000101",
    producto: { name: "Jersey blanco UV manga larga" },
    variante_origen: { Talle: "XL", Color: "Blanco" },
  },
  {
    ...base,
    id: "00000000-0000-4000-8000-000000000102",
    producto: { name: "Jersey blanco UV manga larga" },
    variante_origen: { Talle: "XXL", Color: "Blanco" },
  },
  {
    ...base,
    id: "00000000-0000-4000-8000-000000000103",
    producto: { name: "Jersey blanco UV manga corta" },
    variante_origen: { Talle: "XXL", Color: "Blanco" },
    estado: "listo_retiro",
  },
];

describe("pruebas directas para preparar", () => {
  it("incluye las tres prendas ficticias, deduplica y admite listo_retiro", () => {
    const rows = [...tresPruebas, tresPruebas[0]];
    const result = filtrarPruebasPreparacion(rows);
    expect(result.map((row) => row.id)).toHaveLength(3);
    expect(result.some((row) => row.estado === "listo_retiro")).toBe(true);
  });

  it("incluye también una prueba vinculada sin convertirla en pedido", () => {
    const vinculada = { ...tresPruebas[0], id: "prueba-vinculada-ficticia", order_id: "pedido-ficticio" };
    expect(esPruebaParaPreparar(vinculada)).toBe(true);
    expect(filtrarPruebasPreparacion([vinculada])).toHaveLength(1);
  });

  it("excluye cerradas, devueltas, vendidas, entregadas y cambios", () => {
    const excluidas: PruebaPreparacion[] = [
      { ...tresPruebas[0], id: "devuelta", prueba_resultado: "devuelta" },
      { ...tresPruebas[0], id: "vendida", prueba_resultado: "convertida_en_venta" },
      { ...tresPruebas[0], id: "entregada", estado: "entregado" },
      { ...tresPruebas[0], id: "cerrada", prueba_cierre_at: "2026-01-01T00:00:00Z" },
      { ...tresPruebas[0], id: "cambio", tipo: "cambio" },
    ];
    expect(filtrarPruebasPreparacion(excluidas)).toHaveLength(0);
  });

  it("filtra por alumno y por producto sin mezclar prendas", () => {
    expect(filtrarPruebasPreparacion(tresPruebas, "ficticio")).toHaveLength(3);
    expect(filtrarPruebasPreparacion(tresPruebas, "manga corta")).toHaveLength(1);
    expect(filtrarPruebasPreparacion(tresPruebas, "otra persona")).toHaveLength(0);
    const groups = agruparPruebasPorAlumno(tresPruebas);
    expect(groups).toHaveLength(1);
    expect(groups[0].items).toHaveLength(3);
    expect(new Set(groups[0].items.map((row) => row.variante_origen?.Talle))).toEqual(new Set(["XL", "XXL"]));
  });

  it("genera tres etiquetas distintas con identificador, talle y color", () => {
    const labels = tresPruebas.map(pruebaPreparacionLabelData);
    expect(labels).toHaveLength(3);
    expect(new Set(labels.map((label) => label.id)).size).toBe(3);
    expect(labels.map((label) => label.variante)).toEqual([
      "Talle: XL · Color: Blanco",
      "Talle: XXL · Color: Blanco",
      "Talle: XXL · Color: Blanco",
    ]);
    labels.forEach((label) => {
      expect(label.alumno_nombre).toBe("Alumno Ficticio");
      expect(label.producto).toContain("Jersey blanco UV");
      expect(JSON.stringify(label)).not.toMatch(/qr|http|pago|cobro/i);
    });
  });

  it("sólo permite marcar una prueba activa todavía no preparada", () => {
    expect(puedeMarcarPruebaPreparada(tresPruebas[0])).toBe(true);
    expect(puedeMarcarPruebaPreparada({ ...tresPruebas[0], preparado_at: "2026-01-01T00:00:00Z" })).toBe(false);
    expect(puedeMarcarPruebaPreparada({ ...tresPruebas[0], estado: "entregado" })).toBe(false);
    expect(puedeMarcarPruebaPreparada({ ...tresPruebas[0], prueba_resultado: "devuelta" })).toBe(false);
  });
});
