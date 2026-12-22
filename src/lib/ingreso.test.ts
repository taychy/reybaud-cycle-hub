import { describe, expect, it } from "vitest";
import { PREGUNTA_ALTERNATIVA, bookingUrl, franjaOf, instagramChannel, instagramQuery, withInstagramChannel, groupFees, recommend, whatsappMessage, whatsappUrl, type Answers, type IngresoCtx } from "./ingreso";
import { DEMO_CTX, DEMO_PLANS, INGRESO_DEMO_HOST, isIngresoDemo } from "./ingresoDemo";
import { PUBLIC_REFERENCE_SCHEDULE, closureNotices, hasOpenDate, isClosed, referenceSchedule, rowsToSchedule } from "./publicClassSchedule";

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
  plans: DEMO_PLANS, today: "2026-12-01",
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
    const r = rec({}, { schedule: referenceSchedule("2027-01-02"), services: [], blocks: [], plans: [], today: "2027-01-02" });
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
    const con90: IngresoCtx = { ...ctx, blocks: [...ctx.blocks, { slug: "personalizada-90", sede: "parque", dia_semana: 4, hora_inicio: "10:30:00" }] };
    expect(rec({ objetivo: "tecnica", sede: "parque", disponibilidad: ["semana_manana"] }, con90).booking).toMatchObject({ bookUrl: bookingUrl("personalizada-90"), precio: 300, horarios: ["Parque Sarmiento · Jue 10:30"] });
    // Simulación al 22/12: sin personalizada-90 (inactiva) ni jueves de Parque; la común sigue con sus otros días.
    const t = (a: Partial<Answers>) => recommend({ ...base, objetivo: "tecnica", ...a }, DEMO_CTX);
    expect(t({ sede: "parque", disponibilidad: ["semana_manana"] })).toMatchObject({ booking: undefined, pregunta: PREGUNTA_ALTERNATIVA });
    expect(t({ experiencia: "solo", sede: "parque", disponibilidad: ["semana_manana"] }).booking).toBeUndefined();
    expect(t({ experiencia: "solo", sede: "parque", disponibilidad: ["sabado", "semana_tarde"] }).booking).toMatchObject({ precio: 50500, horarios: ["Parque Sarmiento · Lun 18:00", "Parque Sarmiento · Lun 19:00", "Parque Sarmiento · Sáb 10:00"] });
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

describe("cierres fechados y grilla de 14 días", () => {
  // Las 8 filas públicas de la grilla real al 22/12/2026 (0 = domingo).
  const row = (sede: string, dia_semana: number, hora_inicio: string, hora_fin: string, grupos: string[]) => ({ sede, dia_semana, hora_inicio, hora_fin, grupos });
  const ROWS = [
    row("KDT", 2, "08:30:00", "10:00:00", ["G1", "G2", "G3"]), row("KDT", 2, "18:30:00", "20:00:00", ["G1"]),
    row("KDT", 3, "18:30:00", "20:00:00", ["G1", "G2", "G3"]), row("KDT", 6, "09:00:00", "11:00:00", ["G1", "G2", "G3"]),
    row("KDT", 6, "11:00:00", "12:30:00", ["G4", "Inicial"]), row("Parque Sarmiento", 3, "18:00:00", "19:30:00", ["G3", "G4"]),
    row("Villa Nueva", 2, "08:00:00", "10:00:00", ["G1", "G2", "G3"]), row("Villa Nueva", 4, "08:00:00", "10:00:00", ["G1", "G2", "G3"]),
  ];
  const live = (today: string): IngresoCtx => ({ ...DEMO_CTX, today, schedule: { source: "live", sedes: rowsToSchedule(ROWS) } });
  const at = (today: string, a: Partial<Answers>) => recommend({ ...base, ...a }, live(today));

  it("grilla real: G4 de Parque el miércoles con evaluatoria del lunes, G4 de KDT el sábado y Villa Nueva habitual", () => {
    const parque = at("2026-12-22", { sede: "parque", disponibilidad: ["semana_tarde"] });
    expect(parque.slots?.map((s) => s.text)).toEqual(["Mié 18:00–19:30 · G3 · G4"]);
    expect(parque.booking).toMatchObject({ bookUrl: bookingUrl("clase-evaluatoria"), horarios: ["Parque Sarmiento · Lun 18:00", "Parque Sarmiento · Lun 19:00"] });
    const kdt = at("2026-12-22", {});
    expect(kdt.slots?.map((s) => s.text)).toEqual(["Sáb 11:00–12:30 · G4 · Inicial"]);
    expect(kdt.booking?.horarios).toEqual(["KDT · Sáb 11:30", "KDT · Sáb 12:30"]);
    const vn = at("2026-12-22", { experiencia: "grupo", sede: "villa_nueva", disponibilidad: ["semana_manana"] });
    expect(vn.slots?.map((s) => s.text)).toEqual(["Mar y Jue 08:00–10:00 · G1 · G2 · G3"]);
    // Desde el 22/12 los dos viernes del período (25/12 y 01/01) están cerrados; lunes y miércoles siguen.
    expect(vn.booking?.horarios).toEqual(["Villa Nueva · Lun 08:00", "Villa Nueva · Mié 08:00"]);
    // El viernes vuelve cuando el 08/01 entra en el período.
    expect(at("2026-12-26", { experiencia: "grupo", sede: "villa_nueva", disponibilidad: ["semana_manana"] }).booking?.horarios).toContain("Villa Nueva · Vie 08:00");
  });
  it("Parque Sarmiento: la grilla nunca publica G1 ni G2 y la devolución habla de G3, G4 e Inicial", () => {
    const sedes = rowsToSchedule([
      row("Parque Sarmiento", 3, "18:00:00", "19:30:00", ["G1", "G2", "G3", "G4"]),
      row("Parque Sarmiento", 1, "08:00:00", "09:30:00", ["G1", "G2"]),
      row("KDT", 3, "18:30:00", "20:00:00", ["G1", "G2", "G3"]),
    ]);
    expect(sedes).toEqual([
      { sede: "KDT", slots: [{ days: ["Miércoles"], time: "18:30–20:00", pelotones: ["G1", "G2", "G3"], teachers: [] }] },
      { sede: "Parque Sarmiento", slots: [{ days: ["Miércoles"], time: "18:00–19:30", pelotones: ["G3", "G4"], teachers: [] }] },
    ]);
    for (const experiencia of ["empiezo", "solo"] as const) {
      const r = at("2026-12-22", { experiencia, sede: "parque", disponibilidad: ["semana_tarde"] });
      expect(r.motivo).toContain("G3, G4 e Inicial");
      expect(`${r.titulo} ${r.motivo} ${r.pregunta}`).not.toMatch(/G1|G2|inicial \(G4\)/i);
      expect(r.slots?.map((s) => s.text)).toEqual(["Mié 18:00–19:30 · G3 · G4"]);
      expect(r.booking?.bookUrl).toBe(bookingUrl("clase-evaluatoria"));
    }
    // Sin horario compatible: consulta al equipo, sin turnos ni enlace.
    const sin = at("2026-12-22", { sede: "parque", disponibilidad: ["semana_manana"] });
    expect(sin).toMatchObject({ slots: [], booking: undefined, pregunta: PREGUNTA_ALTERNATIVA });
    // Las demás sedes conservan su texto.
    expect(at("2026-12-22", { experiencia: "grupo" }).motivo).toContain("G1 a G3");
  });
  it("la referencia de diciembre deja de ofrecer jueves en KDT y Parque después del 17/12", () => {
    const days = (today: string, sede: string) => referenceSchedule(today).sedes.find((s) => s.sede === sede)?.slots.flatMap((s) => s.days) ?? [];
    expect(days("2026-12-17", "KDT")).toContain("Jueves");
    expect(days("2026-12-17", "Parque Sarmiento")).toContain("Jueves");
    expect(days("2026-12-18", "KDT")).not.toContain("Jueves");
    expect(days("2026-12-22", "Parque Sarmiento")).toEqual(["Miércoles"]);
    expect(days("2026-12-22", "Villa Nueva")).toEqual(["Martes", "Jueves"]);
    expect(recommend({ ...base, experiencia: "solo", sede: "parque", disponibilidad: ["semana_manana"] }, DEMO_CTX).slots).toEqual([]);
  });
  it("cierres: 25/12 nadie, 24 y 31/12 solo Villa Nueva, enero en KDT y Parque de lunes a viernes desde las 17", () => {
    expect(["KDT", "villa_nueva"].map((s) => isClosed(s, "2026-12-25", "08:00"))).toEqual([true, true]);
    expect(["kdt", "Parque Sarmiento", "Villa Nueva", "villa_nueva"].map((s) => isClosed(s, "2026-12-24", "18:00"))).toEqual([true, true, false, false]);
    expect(isClosed("kdt", "2026-12-31", "18:30")).toBe(true);
    // 05/01/2027 es martes; 09/01/2027, sábado.
    expect([isClosed("kdt", "2027-01-05", "08:30"), isClosed("parque", "2027-01-05", "16:59"), isClosed("kdt", "2027-01-05", "17:00"), isClosed("kdt", "2027-01-09", "09:00"), isClosed("villa_nueva", "2027-01-05", "08:00"), isClosed("kdt", "2027-02-02", "08:30")])
      .toEqual([true, true, false, false, false, false]);
  });
  it("un turno habitual sin ninguna fecha posible en 14 días no se muestra, y el enlace sigue si queda otro día", () => {
    // Jueves de KDT desde el 22/12: solo caen el 24 y el 31.
    expect(hasOpenDate("kdt", 4, "18:30", "2026-12-22")).toBe(false);
    expect(hasOpenDate("villa_nueva", 4, "08:00", "2026-12-22")).toBe(true);
    // Viernes de Villa Nueva: 25/12 y 01/01 cerrados en todas las sedes; el 08/01 abre al entrar en el período.
    expect(hasOpenDate("villa_nueva", 5, "08:00", "2026-12-22")).toBe(false);
    expect(hasOpenDate("villa_nueva", 5, "08:00", "2026-12-26")).toBe(true);
    expect(["kdt", "parque", "villa_nueva"].map((s) => isClosed(s, "2027-01-01", "18:00"))).toEqual([true, true, true]);
    expect(isClosed("villa_nueva", "2027-01-08", "08:00")).toBe(false);
    expect(referenceSchedule("2026-12-22").sedes.find((s) => s.sede === "KDT")?.slots.find((s) => s.days.includes("Miércoles"))?.pelotones).toEqual(["G1", "G2", "G3"]);
    expect(hasOpenDate("villa_nueva", 5, "08:00", "2026-12-25", "2026-12-25")).toBe(false);
    const c: IngresoCtx = { ...live("2027-01-04"), blocks: [
      { slug: "clase-evaluatoria", sede: "kdt", dia_semana: 2, hora_inicio: "08:30:00" },
      { slug: "clase-evaluatoria", sede: "kdt", dia_semana: 2, hora_inicio: "18:00:00" },
    ] };
    const manana = recommend({ ...base, experiencia: "grupo", disponibilidad: ["semana_manana"] }, c);
    expect(manana.booking).toBeUndefined();
    expect(manana.pregunta).toBe(PREGUNTA_ALTERNATIVA);
    const ambas = recommend({ ...base, experiencia: "grupo", disponibilidad: ["semana_manana", "semana_tarde"] }, c);
    expect(ambas.booking).toMatchObject({ bookUrl: bookingUrl("clase-evaluatoria"), horarios: ["KDT · Mar 18:00"] });
  });
  it("avisos fechados, sin vencidos", () => {
    expect(closureNotices("2026-12-22", "live")).toEqual(["24 y 31/12: solo hay actividad en Villa Nueva.", "25/12: sin actividad en ninguna sede.", "01/01: feriado, sin actividad en ninguna sede.", "Enero 2027: KDT y Parque Sarmiento, de lunes a viernes solo desde las 17:00. Sábados y Villa Nueva, horario normal."]);
    expect(closureNotices("2026-12-22", "reference")).toContain("KDT y Parque Sarmiento: no quedan jueves con clase en diciembre.");
    expect(closureNotices("2026-12-26", "live")[0]).toBe("31/12: solo hay actividad en Villa Nueva.");
    expect(closureNotices("2026-12-26", "live").join()).not.toMatch(/25\/12|24/);
    expect(closureNotices("2026-12-01", "live")).toEqual([]);
    expect(closureNotices("2027-01-02", "live").join()).not.toMatch(/01\/01/);
    expect(closureNotices("2027-01-15", "live")).toHaveLength(1);
    expect(closureNotices("2027-02-01", "live")).toEqual([]);
    expect(closureNotices("2026-12-22", "none")).toEqual([]);
  });
});

describe("ingreso · canal de Instagram", () => {
  const EVAL = "/reservar/clase-evaluatoria?utm_source=encuesta&utm_medium=ingreso";
  it("reconoce solo instagram con bio, story o dm", () => {
    expect(instagramChannel("?utm_source=instagram&utm_medium=bio")).toBe("ig_bio");
    expect(instagramChannel("?utm_medium=story&utm_source=Instagram")).toBe("ig_story");
    expect(instagramChannel("utm_source=instagram&utm_medium=dm#x")).toBe("ig_dm");
    for (const s of ["", "?demo=1", "?utm_source=instagram", "?utm_source=instagram&utm_medium=reel", "?utm_source=facebook&utm_medium=bio",
      "?utm_source=instagram2&utm_medium=bio", "?utm_source=instagram&utm_medium=bio&utm_medium=dm", "?utm_source=instagram&utm_medium=constructor", "?utm_medium=bio"])
      expect(instagramChannel(s)).toBeNull();
  });
  it("suma solo utm_content al enlace de evaluatoria y no copia nada más", () => {
    const ch = instagramChannel("?utm_source=instagram&utm_medium=story&utm_campaign=x&email=a@b.com&fbclid=123&nombre=Ana");
    expect(withInstagramChannel(bookingUrl("clase-evaluatoria"), ch)).toBe(`${EVAL}&utm_content=ig_story`);
    expect(withInstagramChannel(bookingUrl("clase-evaluatoria"), "ig_bio")).toBe(`${EVAL}&utm_content=ig_bio`);
    expect(withInstagramChannel(bookingUrl("clase-evaluatoria"), "ig_dm")).toBe(`${EVAL}&utm_content=ig_dm`);
    expect(instagramQuery(ch)).toBe("?utm_source=instagram&utm_medium=story");
  });
  it("sin origen válido deja la URL exacta; otros enlaces y WhatsApp no cambian", () => {
    expect(withInstagramChannel(bookingUrl("clase-evaluatoria"), null)).toBe(EVAL);
    expect(withInstagramChannel(bookingUrl("clase-evaluatoria"), instagramChannel("?utm_source=tiktok&utm_medium=bio&x=1"))).toBe(EVAL);
    expect(withInstagramChannel(bookingUrl("personalizada"), "ig_bio")).toBe(bookingUrl("personalizada"));
    expect(instagramQuery(null)).toBe("");
    const wa = whatsappUrl("Hola");
    expect(wa).toBe("https://wa.me/5491140312299?text=Hola");
    expect(wa).not.toMatch(/utm_|instagram|ig_/);
  });
});
