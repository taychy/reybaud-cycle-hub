import { describe, expect, it } from "vitest";
import { PREGUNTA_ALTERNATIVA, bookingUrl, franjaOf, groupFees, recommend, whatsappMessage, whatsappUrl, type Answers, type IngresoCtx } from "./ingreso";
import { DEMO_CTX, DEMO_PLANS, INGRESO_DEMO_HOST, isIngresoDemo } from "./ingresoDemo";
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
  plans: DEMO_PLANS,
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
  it("cuotas: solo categoría grupal con frecuencia exacta, aunque clases_por_semana sea null; nunca pista, distancia, bono ni test", () => {
    expect(groupFees(DEMO_PLANS)).toEqual([
      { label: "1 vez por semana", precio: 73500, moneda: "ARS" },
      { label: "2 veces por semana", precio: 80000, moneda: "ARS" },
      { label: "Pase libre", precio: 94000, moneda: "ARS" },
    ]);
    expect(groupFees([])).toEqual([]);
    // Pista marcada como grupal tampoco entra, y dos candidatos para una frecuencia no se resuelven por precio.
    expect(groupFees([{ id: "p", nombre: "Pista 2x semana", precio: 140500, moneda: "ARS", clases_por_semana: 2, frecuencia: "2x_semana", categoria: "grupal" }])).toEqual([]);
    const dup = { id: "x", nombre: "Grupal 2x promo", precio: 1, moneda: "ARS", frecuencia: "2x_semana", categoria: "grupal" };
    expect(groupFees([...DEMO_PLANS, dup]).map((f) => f.label)).toEqual(["1 vez por semana", "Pase libre"]);
  });
  it("evaluatoria: solo turnos de la franja elegida en una sede con clase compatible; sin combinación no hay turnos ni enlace", () => {
    expect(rec({}).booking).toMatchObject({ bookUrl: "/reservar/clase-evaluatoria?utm_source=encuesta&utm_medium=ingreso", horarios: ["KDT · Sáb 10:00–11:00"] });
    // Evaluatoria en KDT es sábado: quien solo puede a la tarde entre semana recibe consulta.
    const tarde = rec({ experiencia: "grupo", disponibilidad: ["semana_tarde"] });
    expect(tarde.booking).toBeUndefined();
    expect(tarde.pregunta).toBe(PREGUNTA_ALTERNATIVA);
    // Parque tiene clase pero no evaluatoria.
    expect(rec({ experiencia: "solo", sede: "parque", disponibilidad: ["semana_manana"] }).booking).toBeUndefined();
    // Cualquier sede: la evaluatoria de Villa Nueva no aparece para una clase que solo calza en KDT.
    expect(rec({ sede: "cualquiera", disponibilidad: ["sabado", "semana_manana"] }).booking?.horarios).toEqual(["KDT · Sáb 10:00–11:00"]);
    expect(rec({ sede: "villa_nueva", disponibilidad: ["semana_manana"] }).booking).toBeUndefined();
  });
  it("horarios variables más días concretos no amplían la disponibilidad", () => {
    const r = recommend({ ...base, experiencia: "grupo", sede: "cualquiera", disponibilidad: ["variable", "sabado"] }, DEMO_CTX);
    expect(r.slots?.map((s) => s.text)).toEqual(["Sáb 09:00–11:00 · G1 · G2 · G3"]);
    expect(r.booking?.horarios).toEqual(["KDT · Sáb 11:30", "KDT · Sáb 12:30"]);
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
  it("técnica: personalizada común, y para inicial solo la de 90, sin sustituirla", () => {
    expect(rec({ objetivo: "tecnica", experiencia: "solo", disponibilidad: ["semana_tarde"] }).booking?.bookUrl).toBe(bookingUrl("personalizada"));
    expect(rec({ objetivo: "tecnica", experiencia: "solo", disponibilidad: ["sabado"] }).booking).toBeUndefined();
    // Inicial sin turno de 90 compatible: consulta, aunque exista la común en esa franja.
    const sin90 = rec({ objetivo: "tecnica", disponibilidad: ["semana_tarde"] });
    expect(sin90.booking).toBeUndefined();
    expect(sin90.pregunta).toBe(PREGUNTA_ALTERNATIVA);
    const t = (a: Partial<Answers>) => recommend({ ...base, objetivo: "tecnica", ...a }, DEMO_CTX).booking;
    expect(t({ sede: "parque", disponibilidad: ["semana_manana"] })).toMatchObject({ bookUrl: bookingUrl("personalizada-90"), precio: 75750, horarios: ["Parque Sarmiento · Jue 10:30"] });
    expect(t({ sede: "kdt", disponibilidad: ["sabado"] })).toBeUndefined();
    expect(t({ experiencia: "solo", sede: "parque", disponibilidad: ["sabado"] })).toMatchObject({ precio: 50500, horarios: ["Parque Sarmiento · Sáb 10:00"] });
  });
});

describe("simulación de ingreso", () => {
  it("solo con el hostname exacto del borrador y ?demo=1", () => {
    expect(isIngresoDemo(INGRESO_DEMO_HOST, "?demo=1")).toBe(true);
    for (const [h, q] of [[INGRESO_DEMO_HOST, ""], [INGRESO_DEMO_HOST, "?demo=0"], ["reybaud-app.com", "?demo=1"], ["www.reybaud-app.com", "?demo=1"], ["localhost", "?demo=1"], [`x.${INGRESO_DEMO_HOST}`, "?demo=1"], ["id-preview--6a1f3174-a013-459c-8bd9-30c01c52e32a.lovable.app", "?demo=1"]])
      expect(isIngresoDemo(h, q)).toBe(false);
  });
  it("da la devolución completa con los datos de prueba", () => {
    const r = recommend(base, DEMO_CTX);
    expect(r.slots?.map((s) => s.text)).toEqual(["Sáb 11:00–12:30 · G4 · Inicial"]);
    expect(r.fees?.map((f) => f.precio)).toEqual([73500, 80000, 94000]);
    expect(r.booking).toMatchObject({ precio: 50500, horarios: ["KDT · Sáb 11:30", "KDT · Sáb 12:30"] });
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
