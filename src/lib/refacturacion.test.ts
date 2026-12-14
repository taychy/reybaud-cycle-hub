import { describe, expect, it } from "vitest";
import {
  centavosDe, lineasFactura, parseImporteCentavos, pasoRefacturacion, validarItemsRefacturacion,
} from "./refacturacion";

describe("importes en centavos", () => {
  it("interpreta formatos argentinos sin perder centavos", () => {
    expect(parseImporteCentavos("1.234,56")).toBe(123456);
    expect(parseImporteCentavos("1234,5")).toBe(123450);
    expect(parseImporteCentavos("700.000")).toBe(70000000);
    expect(parseImporteCentavos("1234.56")).toBe(123456);
    expect(parseImporteCentavos("$ 0,10")).toBe(10);
    expect(centavosDe(0.1 + 0.2)).toBe(30);
  });
  it("rechaza importes inválidos", () => {
    for (const t of ["", "abc", "-5", "1,234", "1,2,3", "12.34.5", "1.2345,00"]) {
      expect(parseImporteCentavos(t)).toBeNull();
    }
  });
});

describe("validación de los dos ítems", () => {
  const item = (descripcion: string, importe_centavos: number | null) => ({ descripcion, importe_centavos });
  it("acepta dos importes positivos que suman el total original", () => {
    const v = validarItemsRefacturacion([item("  Alojamiento  camp ", 60000000), item("Servicios", 23000000)], 83000000);
    expect(v.ok).toBe(true);
    expect(v.items).toEqual([
      { descripcion: "Alojamiento camp", importe_centavos: 60000000 },
      { descripcion: "Servicios", importe_centavos: 23000000 },
    ]);
  });
  it("rechaza si sobra o falta un centavo", () => {
    expect(validarItemsRefacturacion([item("Uno", 100), item("Dos", 199)], 300)).toMatchObject({ ok: false, diferenciaCentavos: 1 });
    expect(validarItemsRefacturacion([item("Uno", 100), item("Dos", 201)], 300)).toMatchObject({ ok: false, diferenciaCentavos: -1 });
  });
  it("rechaza importes en cero, negativos, con fracción de centavo o sin descripción", () => {
    expect(validarItemsRefacturacion([item("Uno", 0), item("Dos", 300)], 300).ok).toBe(false);
    expect(validarItemsRefacturacion([item("Uno", -100), item("Dos", 400)], 300).ok).toBe(false);
    expect(validarItemsRefacturacion([item("Uno", 100.5), item("Dos", 199.5)], 300).ok).toBe(false);
    expect(validarItemsRefacturacion([item("", 100), item("Dos", 200)], 300).ok).toBe(false);
    expect(validarItemsRefacturacion([item("Uno", null), item("Dos", 300)], 300).ok).toBe(false);
  });
  it("exige exactamente dos ítems", () => {
    expect(validarItemsRefacturacion([item("Uno", 300)], 300).ok).toBe(false);
    expect(validarItemsRefacturacion([item("Uno", 100), item("Dos", 100), item("Tres", 100)], 300).ok).toBe(false);
  });
});

describe("pasos de la refacturación", () => {
  const total = 83000000;
  const nc = (estado: string, monto = 830000, cae: string | null = estado === "emitida" ? "123" : null) => ({ estado, monto, cae });
  it("no habilita el reemplazo antes de la nota de crédito total autorizada", () => {
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: false, notas: [] })).toBe("preparar");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [] })).toBe("emitir_nc");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [nc("procesando")] })).toBe("nc_en_proceso");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [nc("enviando")] })).toBe("nc_en_proceso");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [nc("emitida", 830000, null)] })).toBe("nc_en_proceso");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [nc("error")] })).toBe("emitir_nc");
  });
  it("habilita el reemplazo solo con una nota de crédito total con CAE", () => {
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [nc("emitida")] })).toBe("emitir_reemplazo");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: false, notas: [nc("emitida")] })).toBe("preparar");
  });
  it("bloquea con nota de crédito parcial", () => {
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [nc("emitida", 100000)] })).toBe("bloqueada_parcial");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas: [nc("procesando", 829999.99)] })).toBe("bloqueada_parcial");
  });
  it("con reemplazo creado nunca vuelve a pedir nota de crédito ni otro reemplazo", () => {
    const notas = [nc("emitida")];
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas, reemplazo: { estado: "sin_factura" } })).toBe("emitir_reemplazo");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas, reemplazo: { estado: "error" } })).toBe("emitir_reemplazo");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas, reemplazo: { estado: "emitiendo" } })).toBe("reemplazo_en_proceso");
    expect(pasoRefacturacion({ totalCentavos: total, planGuardado: true, notas, reemplazo: { estado: "emitida", cae: "9" } })).toBe("completa");
  });
});

describe("renglones del PDF", () => {
  it("muestra los dos ítems con sus importes cuando suman el total", () => {
    expect(lineasFactura({
      concepto: "A + B", monto: 830000,
      items: [{ descripcion: "Alojamiento", importe_centavos: 60000000 }, { descripcion: "Servicios", importe_centavos: 23000000 }],
    })).toEqual([{ descripcion: "Alojamiento", importe: 600000 }, { descripcion: "Servicios", importe: 230000 }]);
  });
  it("una factura común o ítems inconsistentes quedan en un único renglón por el total", () => {
    expect(lineasFactura({ concepto: "Mensualidad", monto: 1000 })).toEqual([{ descripcion: "Mensualidad", importe: 1000 }]);
    expect(lineasFactura({
      concepto: "A + B", monto: 1000,
      items: [{ descripcion: "Uno", importe_centavos: 50000 }, { descripcion: "Dos", importe_centavos: 40000 }],
    })).toEqual([{ descripcion: "A + B", importe: 1000 }]);
  });
});
