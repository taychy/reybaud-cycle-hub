import { describe, expect, it } from "vitest";
import {
  argentinaToday, customPeriod, emittedInPeriod, emittedPeriodFilter, inBillingPeriod, invoiceNumberPattern,
  matchesInvoiceNumber, monthPeriod, parseInvoiceNumberSearch, readBillingPeriod, writeBillingPeriod,
} from "./billingPeriod";

const dec = monthPeriod("2026-12")!;

describe("Facturación · período global", () => {
  it("el mes va de las 00:00 de Argentina del día 1 (inclusive) a las 00:00 del día siguiente al último (exclusivo)", () => {
    expect(dec.startIso).toBe("2026-12-01T03:00:00.000Z");
    expect(dec.endIso).toBe("2027-01-01T03:00:00.000Z");
    expect(inBillingPeriod("2026-12-01T03:00:00.000Z", dec)).toBe(true);
    expect(inBillingPeriod("2026-12-01T02:59:59.999Z", dec)).toBe(false);
    expect(inBillingPeriod("2027-01-01T02:59:59.999Z", dec)).toBe(true);
    expect(inBillingPeriod("2027-01-01T03:00:00.000Z", dec)).toBe(false);
  });
  it("por defecto es el mes actual de Argentina, aunque en UTC ya sea el mes siguiente", () => {
    const now = new Date("2027-01-01T01:30:00Z"); // 31/12 22:30 en Argentina
    expect(argentinaToday(now)).toBe("2026-12-31");
    expect(readBillingPeriod(new URLSearchParams(), now).key).toBe("actual:2026-12-01:2026-12-31");
    expect(readBillingPeriod(new URLSearchParams("periodo=anterior"), now).key).toBe("anterior:2026-11-01:2026-11-30");
    expect(readBillingPeriod(new URLSearchParams("periodo=anterior"), new Date("2027-01-15T12:00:00Z")).label).toBe("diciembre 2026");
  });
  it("mes y año elegidos, con febrero bisiesto", () => {
    expect(monthPeriod("2028-02")!.to).toBe("2028-02-29");
    expect(readBillingPeriod(new URLSearchParams("periodo=mes&mes=2026-10")).label).toBe("octubre 2026");
  });
  it("personalizado admite hasta 90 días contando ambos extremos", () => {
    const ok = customPeriod("2026-10-01", "2026-12-29");
    expect("period" in ok && ok.period.endIso).toBe("2026-12-30T03:00:00.000Z");
    expect(customPeriod("2026-10-01", "2026-12-30")).toEqual({ error: "El período puede abarcar hasta 90 días; elegiste 91." });
    expect("period" in customPeriod("2026-12-14", "2026-12-14")).toBe(true);
    expect("error" in customPeriod("2026-12-15", "2026-12-14")).toBe(true);
    expect("error" in customPeriod("2026-02-30", "2026-03-01")).toBe(true);
    expect("error" in customPeriod("", "2026-03-01")).toBe(true);
  });
  it("un valor inválido en la URL vuelve al mes actual y escribir conserva los demás filtros", () => {
    const now = new Date("2026-12-14T15:00:00Z");
    expect(readBillingPeriod(new URLSearchParams("periodo=rango&desde=2026-01-01&hasta=2026-12-31"), now).mode).toBe("actual");
    expect(readBillingPeriod(new URLSearchParams("periodo=mes&mes=2026-13"), now).mode).toBe("actual");
    const custom = customPeriod("2026-11-20", "2026-12-05");
    const next = writeBillingPeriod(new URLSearchParams("tab=historial&q=Ana&periodo=mes&mes=2026-10"), "period" in custom ? custom.period : dec);
    expect(next.toString()).toBe("tab=historial&q=Ana&periodo=rango&desde=2026-11-20&hasta=2026-12-05");
    expect(writeBillingPeriod(next, readBillingPeriod(new URLSearchParams(), now)).toString()).toBe("tab=historial&q=Ana");
  });
  it("emitidas usan fecha de emisión y, si falta, fecha de creación", () => {
    expect(emittedInPeriod({ fecha_emision: "2026-12-10T12:00:00Z", created_at: "2026-11-01T12:00:00Z" }, dec)).toBe(true);
    expect(emittedInPeriod({ fecha_emision: "2026-11-30T12:00:00Z", created_at: "2026-12-05T12:00:00Z" }, dec)).toBe(false);
    expect(emittedInPeriod({ fecha_emision: null, created_at: "2026-12-05T12:00:00Z" }, dec)).toBe(true);
    expect(emittedPeriodFilter(dec)).toBe("and(fecha_emision.gte.2026-12-01T03:00:00.000Z,fecha_emision.lt.2027-01-01T03:00:00.000Z),and(fecha_emision.is.null,created_at.gte.2026-12-01T03:00:00.000Z,created_at.lt.2027-01-01T03:00:00.000Z)");
  });
});

describe("Historial · búsqueda por N° de factura", () => {
  const stored = ["00001-00000131", "00003-00000131", "00001-00001131", "00001-00000013", "FC-0001-00000131"];
  it.each(["131", "00000131", " 131 "])("%s encuentra el número exacto en todos los puntos de venta", (term) => {
    expect(stored.filter((s) => matchesInvoiceNumber(s, term))).toEqual(["00001-00000131", "00003-00000131", "FC-0001-00000131"]);
    expect(invoiceNumberPattern(parseInvoiceNumberSearch(term)!)).toBe("%-00000131");
  });
  it.each(["00001-00000131", "1-131"])("%s limita al punto de venta indicado", (term) => {
    expect(stored.filter((s) => matchesInvoiceNumber(s, term))).toEqual(["00001-00000131"]);
    expect(invoiceNumberPattern(parseInvoiceNumberSearch(term)!)).toBe("00001-00000131");
  });
  it("un nombre o texto mixto no se trata como número", () => {
    expect(parseInvoiceNumberSearch("Ana 131")).toBeNull();
    expect(parseInvoiceNumberSearch("")).toBeNull();
    expect(parseInvoiceNumberSearch("123456789")).toBeNull();
  });
  it("se combina con período, origen y monto", () => {
    const rows = [
      { n: "00001-00000131", segmento: "viajes", monto: 800000, fecha_emision: "2026-12-10T12:00:00Z" },
      { n: "00003-00000131", segmento: "viajes", monto: 800000, fecha_emision: "2026-11-10T12:00:00Z" },
      { n: "00001-00000131", segmento: "escuela", monto: 800000, fecha_emision: "2026-12-10T12:00:00Z" },
      { n: "00002-00000131", segmento: "viajes", monto: 100000, fecha_emision: "2026-12-10T12:00:00Z" },
    ];
    const hits = rows.filter((r) => matchesInvoiceNumber(r.n, "131") && r.segmento === "viajes" && r.monto >= 700000 && emittedInPeriod(r, dec));
    expect(hits).toHaveLength(1);
  });
});
