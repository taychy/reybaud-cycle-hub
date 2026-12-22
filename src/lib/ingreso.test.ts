import { describe, expect, it } from "vitest";
import { bookingUrl, franjaOf, groupFees, recommend, whatsappMessage, whatsappUrl, type Answers, type IngresoCtx } from "./ingreso";
import { PUBLIC_REFERENCE_SCHEDULE, referenceSchedule, rowsToSchedule } from "./publicClassSchedule";

const ctx: IngresoCtx = {
  schedule: { source: "reference", sedes: PUBLIC_REFERENCE_SCHEDULE },
  services: [
    { id: "e", slug: "clase-evaluatoria", nombre: "Clase evaluatoria", precio: 100, moneda: "ARS" },
    { id: "p", slug: "personalizada", nombre: "Personalizada", precio: 200, moneda: "ARS" },
    { id: "p90", slug: "personalizada-90", nombre: "Personalizada 90", precio: 300, moneda: "ARS" },
  ],
  blocks: [
    { slug: "clase-evaluatoria", sede: "kdt", dia_semana: 6, hora_inicio: "10:00:00", hora_fin: "11:00:00" },
    { slug: "clase-evaluatoria", sede: "villa_nueva", dia_semana: 2, hora_inicio: "08:00:00", hora_fin: "09:00:00" },
    { slug: "personalizada", sede: "kdt", dia_semana: 3, hora_inicio: "15:00:00", hora_fin: "16:00:00" },
  ],
  plans: [
    { id: "1", nombre: "Grupal 1x", precio: 10, moneda: "ARS", clases_por_semana: 1 },
    { id: "2", nombre: "Grupal 2x", precio: 20, moneda: "ARS", clases_por_semana: 2 },
    { id: "3", nombre: "Pase Libre", precio: 30, moneda: "ARS", clases_por_semana: null },
    { id: "4", nombre: "Asesoría Personalizada", precio: 75, moneda: "USD", clases_por_semana: null, categoria: "asesoria" },
    { id: "5", nombre: "Formación Inicial", precio: 99, moneda: "ARS", clases_por_semana: 1, es_programa_cerrado: true },
  ],
};
const base: Answers = { experiencia: "empiezo", bici: "ruta", objetivo: "grupo", sede: "kdt", disponibilidad: ["sabado"] };
const rec = (a: Partial<Answers>, c: IngresoCtx = ctx) => recommend({ ...base, ...a }, c);

describe("encuesta de ingreso · compatibilidad", () => {
  it("deriva al equipo, sin oferta ni pago, a quien no sabe andar, no tiene bici o trae MTB u otra", () => {
    for (const a of [{ experiencia: "no_se_andar" }, { bici: "ninguna" }, { bici: "mtb" }, { bici: "urbana" }] as Partial<Answers>[]) {
      const r = rec(a);
      expect(r.kind).toBe("equipo");
      expect(r.booking ?? r.link ?? r.fees).toBeUndefined();
    }
  });
  it("deriva al equipo cuando los horarios son solo variables", () => {
    expect(rec({ disponibilidad: ["variable"] }).kind).toBe("equipo");
    expect(rec({ objetivo: "tecnica", disponibilidad: ["variable"] }).kind).toBe("equipo");
    expect(rec({ disponibilidad: ["variable", "sabado"] }).kind).toBe("grupo");
  });
  it("al principiante que busca grupo solo le muestra G4 / inicial", () => {
    const r = rec({});
    expect(r.slots?.map((s) => s.text)).toEqual(["Sáb 11:00–12:30 · G4 · Inicial"]);
    expect(rec({ experiencia: "grupo" }).slots?.map((s) => s.text)).toEqual(["Sáb 09:00–11:00 · G1 · G2 · G3"]);
  });
  it("muestra las cuotas 1x, 2x y libre del catálogo, sin asesoría ni formación", () => {
    expect(groupFees(ctx.plans)).toEqual([
      { label: "1 vez por semana", precio: 10, moneda: "ARS" },
      { label: "2 veces por semana", precio: 20, moneda: "ARS" },
      { label: "Pase libre", precio: 30, moneda: "ARS" },
    ]);
    expect(groupFees([])).toEqual([]);
  });
  it("ofrece turnos de evaluatoria solo si clase y evaluatoria coinciden con la selección en la misma sede", () => {
    expect(rec({}).booking?.bookUrl).toBe("/reservar/clase-evaluatoria?utm_source=encuesta&utm_medium=ingreso");
    // Evaluatoria en KDT es sábado: quien solo puede a la tarde entre semana no ve el botón.
    expect(rec({ experiencia: "grupo", disponibilidad: ["semana_tarde"] }).booking?.bookUrl).toBeNull();
    // Parque tiene clase pero no evaluatoria: sin botón.
    expect(rec({ experiencia: "solo", sede: "parque", disponibilidad: ["semana_manana"] }).booking?.bookUrl).toBeNull();
    // Cualquier sede: la evaluatoria de Villa Nueva no habilita una clase que solo calza en KDT.
    expect(rec({ experiencia: "empiezo", sede: "cualquiera", disponibilidad: ["sabado", "semana_manana"] }).booking?.bookUrl).not.toBeNull();
    expect(rec({ experiencia: "empiezo", sede: "villa_nueva", disponibilidad: ["semana_manana"] }).booking?.bookUrl).toBeNull();
  });
  it("sin horario publicado ni servicios no promete nada", () => {
    const r = rec({}, { schedule: referenceSchedule("2027-01-02"), services: [], blocks: [], plans: [] });
    expect(r.slots).toEqual([]);
    expect(r.booking).toBeUndefined();
    expect(r.fees).toEqual([]);
    expect(r.scheduleSource).toBe("none");
  });
  it("dirige fondos, camp, plan, remoto y conocer a su destino, sin cotizar", () => {
    expect(rec({ objetivo: "fondos" })).toMatchObject({ kind: "fondos", link: { to: "/registro" } });
    expect(rec({ objetivo: "camp" })).toMatchObject({ kind: "camp", link: { to: "/eventos" } });
    expect(rec({ objetivo: "plan" })).toMatchObject({ kind: "asesoria", link: { to: "/asesoria" } });
    expect(rec({ sede: "distancia" })).toMatchObject({ kind: "asesoria", link: { to: "/asesoria" } });
    expect(rec({ objetivo: "conocer" })).toMatchObject({ kind: "conocer", link: { to: "/conecta" } });
  });
  it("técnica: personalizada, o de 90 para inicial solo si existe; sin turno compatible no hay enlace", () => {
    expect(rec({ objetivo: "tecnica", experiencia: "solo", disponibilidad: ["semana_tarde"] }).booking?.bookUrl).toBe(bookingUrl("personalizada"));
    expect(rec({ objetivo: "tecnica", experiencia: "solo", disponibilidad: ["sabado"] }).booking?.bookUrl).toBeNull();
    expect(rec({ objetivo: "tecnica", disponibilidad: ["semana_tarde"] }).booking?.bookUrl).toBe(bookingUrl("personalizada"));
    const con90 = { ...ctx, blocks: [...ctx.blocks, { slug: "personalizada-90", sede: "kdt" as const, dia_semana: 1, hora_inicio: "16:00:00", hora_fin: "17:30:00" }] };
    expect(rec({ objetivo: "tecnica", disponibilidad: ["semana_tarde"] }, con90).booking?.bookUrl).toBe(bookingUrl("personalizada-90"));
    expect(rec({ objetivo: "tecnica", experiencia: "solo", disponibilidad: ["semana_tarde"] }, con90).booking?.bookUrl).toBe(bookingUrl("personalizada"));
  });
});

describe("encuesta de ingreso · enlaces", () => {
  it("el enlace de turnera lleva solo la atribución, sin datos personales", () => {
    expect(bookingUrl("clase-evaluatoria").split("?")[1]).toBe("utm_source=encuesta&utm_medium=ingreso");
  });
  it("arma un mensaje natural con las respuestas y una pregunta, hacia el WhatsApp de la escuela", () => {
    const msg = whatsappMessage(base, "En qué grupo empezaría?");
    expect(msg).toBe("Hola, completé la encuesta de ingreso de Reybaud. Ya pedaleo y estoy empezando, tengo bici de ruta y busco entrenar en grupo. Me queda mejor KDT, en Palermo y puedo los sábados. En qué grupo empezaría?");
    expect(msg).not.toMatch(/[¿¡]/);
    expect(whatsappUrl(msg)).toBe(`https://wa.me/5491140312299?text=${encodeURIComponent(msg)}`);
  });
});

describe("horario público compartido", () => {
  it("la referencia de diciembre vale hasta el 31/12/2026 y después no muestra nada", () => {
    expect(referenceSchedule("2026-12-31").source).toBe("reference");
    expect(referenceSchedule("2027-01-01")).toEqual({ source: "none", sedes: [] });
  });
  it("la referencia no publica Formación ni profesores", () => {
    const slots = PUBLIC_REFERENCE_SCHEDULE.flatMap((s) => s.slots);
    expect(slots.some((s) => s.pelotones.some((g) => /formaci/i.test(g)))).toBe(false);
    expect(slots.every((s) => s.teachers.length === 0)).toBe(true);
  });
  it("agrupa las filas del servidor por franja y descarta Formación", () => {
    expect(rowsToSchedule([
      { sede: "KDT", dia_semana: 2, hora_inicio: "08:30:00", hora_fin: "10:00:00", grupos: ["G2", "G1", "G1"] },
      { sede: "KDT", dia_semana: 4, hora_inicio: "08:30:00", hora_fin: "10:00:00", grupos: ["G1", "G2"] },
      { sede: "KDT", dia_semana: 6, hora_inicio: "11:30:00", hora_fin: "13:00:00", grupos: ["Formación"] },
    ])).toEqual([{ sede: "KDT", slots: [{ days: ["Martes", "Jueves"], time: "08:30–10:00", pelotones: ["G1", "G2"], teachers: [] }] }]);
  });
  it("clasifica franjas con 0 = domingo", () => {
    expect([franjaOf(0, "09:00"), franjaOf(6, "09:00"), franjaOf(2, "08:30"), franjaOf(2, "18:30")]).toEqual(["domingo", "sabado", "semana_manana", "semana_tarde"]);
  });
});
