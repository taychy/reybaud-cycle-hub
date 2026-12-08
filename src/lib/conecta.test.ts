import { describe, expect, it } from "vitest";
import { extractUtm, formatConectaEventDate, localToday, newsletterEmailSchema, pickConectaEvents, type ConectaEvent } from "./conecta";

const ev = (over: Partial<ConectaEvent>): ConectaEvent => ({
  id: over.id ?? "x", title: "Evento", date: "2027-01-18", end_date: null, type: "camp", location: null, image_url: null,
  estado_publicacion: "publicado", is_active: true, visible_to_students: true, metadata: null, ...over,
});

describe("conecta: destacados", () => {
  const today = "2026-12-08";
  it("muestra solo eventos publicados, abiertos y no vencidos, por fecha", () => {
    const list = pickConectaEvents([
      ev({ id: "tarde", date: "2027-06-10" }),
      ev({ id: "vencido", date: "2026-12-01", end_date: "2026-12-05" }),
      ev({ id: "borrador", estado_publicacion: "borrador" }),
      ev({ id: "proximamente", estado_publicacion: "proximamente" }),
      ev({ id: "agotado", estado_publicacion: "agotado" }),
      ev({ id: "cerrado", estado_publicacion: "cerrado" }),
      ev({ id: "inactivo", is_active: false }),
      ev({ id: "oculto", visible_to_students: false }),
      ev({ id: "solo-alumnos", metadata: { public_audience: "students_only" } }),
      ev({ id: "solo-activos", metadata: { active_students_only: true } }),
      ev({ id: "hoy", date: "2026-12-08", end_date: "2026-12-08" }),
      ev({ id: "en-curso", date: "2026-12-05", end_date: "2026-12-10" }),
    ], today);
    expect(list.map((e) => e.id)).toEqual(["en-curso", "hoy", "tarde"]);
  });
  it("limita la cantidad", () => {
    const many = Array.from({ length: 9 }, (_, i) => ev({ id: `e${i}`, date: `2027-0${i + 1}-10` }));
    expect(pickConectaEvents(many, today)).toHaveLength(4);
  });
});

describe("conecta: fechas literales", () => {
  it("no corre el día por zona horaria", () => {
    expect(formatConectaEventDate(ev({ date: "2026-12-13", end_date: "2026-12-13" }))).toBe("13 dic 2026");
    expect(formatConectaEventDate(ev({ date: "2027-01-18", end_date: "2027-01-24" }))).toBe("18–24 ene 2027");
    expect(formatConectaEventDate(ev({ date: "2027-06-30", end_date: "2027-07-05" }))).toBe("30 jun – 5 jul 2027");
    expect(formatConectaEventDate(ev({ date: "2026-12-30", end_date: "2027-01-02" }))).toBe("30 dic 2026 – 2 ene 2027");
  });
  it("respeta fechas a confirmar", () => {
    expect(formatConectaEventDate(ev({ metadata: { dates_tbd: true } }))).toBe("Fechas a confirmar");
  });
  it("arma la fecha local de hoy", () => {
    expect(localToday(new Date(2026, 11, 8, 23, 59))).toBe("2026-12-08");
  });
});

describe("conecta: alta a novedades", () => {
  it("valida el email", () => {
    expect(newsletterEmailSchema.safeParse("  ana@ejemplo.com ").success).toBe(true);
    expect(newsletterEmailSchema.safeParse("").success).toBe(false);
    expect(newsletterEmailSchema.safeParse("ana@").success).toBe(false);
    expect(newsletterEmailSchema.safeParse("a".repeat(250) + "@ejemplo.com").success).toBe(false);
  });
  it("toma solo UTM conocidos y los recorta", () => {
    expect(extractUtm("?utm_source=qr&utm_medium=print&otra=1&utm_campaign=&utm_term=" + "x".repeat(200))).toEqual({
      utm_source: "qr", utm_medium: "print", utm_term: "x".repeat(120),
    });
    expect(extractUtm("")).toEqual({});
  });
});
