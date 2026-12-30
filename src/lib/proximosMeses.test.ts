import { describe, expect, it } from "vitest";
import { activityKey, buildUpcomingMonths, upcomingMonthsNeeded, type UpcomingSub } from "./proximosMeses";
import { debtPayment, type PendienteMensualidad } from "./portalPagos";
import { isFuturePeriod } from "./paymentReuseSub";

const PL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", G2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", AS = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const grupal = (nombre: string) => ({ nombre, categoria: "grupal", moneda: "ARS", tipo: "suscripcion", tipo_consumo: "mensual", frecuencia: "2x_semana" });
const sub = (o: Partial<UpcomingSub>): UpcomingSub => ({
  id: "s", plan_id: PL, effective: "activa", cancelada_at: null, fecha_inicio: "2026-12-01", fecha_fin: "2026-12-31",
  precio_base: 94000, precio_final: 94000, autoCharge: false, plan: grupal("Pase Libre mensual"), ...o,
});
const pend = (o: Partial<PendienteMensualidad>): PendienteMensualidad => ({
  suscripcion_id: "jan", plan_id: G2, plan_nombre: "Grupal 2x mensual", periodo_inicio: "2027-01-01", periodo_fin: "2027-01-31",
  importe: 80000, saldo: 80000, moneda: "ARS", estado: "pendiente", es_historica: false, ...o,
});
const today = "2026-12-29";
const dic = sub({ id: "dic" });
const ene = sub({ id: "jan", plan_id: G2, effective: "pendiente", fecha_inicio: "2027-01-01", fecha_fin: "2027-01-31", precio_base: 80000, precio_final: 80000, plan: grupal("Grupal 2x mensual") });
const tarifa = (planId: string) => (planId === G2 ? 86000 : 100000);

describe("Próximos meses — caso Pase Libre pago + Grupal 2x pendiente de enero", () => {
  const rows = buildUpcomingMonths({ subs: [dic, ene], pendientes: [pend({})], today, months: 3, tarifa });

  it("enero se paga sobre la MISMA cuota y por su saldo real; nunca otra alta ni renovación del Pase Libre", () => {
    expect(rows.map((r) => r.fechaInicio)).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
    expect(rows[0]).toMatchObject({ kind: "existente", subId: "jan", planId: G2, amount: 80000, amountKind: "real", estado: "pendiente", action: { type: "pay" } });
    expect(rows.some((r) => r.planId === PL)).toBe(false);
    expect(rows.filter((r) => r.fechaInicio === "2027-01-01")).toHaveLength(1);
  });
  it("no mueve diciembre ni escribe febrero: febrero es una proyección sin id, estimada y en espera de enero", () => {
    expect(rows.some((r) => r.fechaInicio < "2027-01-01")).toBe(false);
    expect(rows[1]).toMatchObject({ kind: "proyectado", subId: null, sourceSubId: "jan", planId: G2, amount: 86000, amountKind: "estimado", estado: "a_generar", action: { type: "anterior", label: "enero 2027" } });
    expect(rows[2].action).toEqual({ type: "anterior", label: "enero 2027" });
  });
  it("una cuota a la vez: solo un mes ofrece Pagar", () => {
    expect(rows.filter((r) => r.action.type === "pay")).toHaveLength(1);
  });
  it("cambio de año y «Ver más» de a tres, sin tope", () => {
    const more = buildUpcomingMonths({ subs: [dic, ene], pendientes: [pend({})], today, months: 15, tarifa });
    expect(more).toHaveLength(15);
    expect(more[12]).toMatchObject({ fechaInicio: "2028-01-01", fechaFin: "2028-01-31", periodo: "enero 2028" });
  });
});

describe("Próximos meses — reglas", () => {
  it("sin cuota futura: continúa el plan vigente y el primer mes se puede pagar; el siguiente espera", () => {
    const rows = buildUpcomingMonths({ subs: [dic], pendientes: [], today, months: 3, tarifa });
    expect(rows[0]).toMatchObject({ kind: "proyectado", planId: PL, sourceSubId: "dic", amount: 100000, action: { type: "pay" } });
    expect(rows[1].action).toEqual({ type: "anterior", label: "enero 2027" });
  });
  it("mes siguiente ya pago: habilita el que sigue", () => {
    const rows = buildUpcomingMonths({ subs: [dic, { ...ene, effective: "activa" }], pendientes: [], today, months: 2, tarifa });
    expect(rows[0]).toMatchObject({ subId: "jan", estado: "pagado", action: { type: "none" } });
    expect(rows[1]).toMatchObject({ fechaInicio: "2027-02-01", kind: "proyectado", planId: G2, action: { type: "pay" } });
  });
  it("espera la verificación sin volver a pedir el pago ni saltear a otra cuota", () => {
    const feb = { ...ene, id: "feb", fecha_inicio: "2027-02-01", fecha_fin: "2027-02-28" };
    const pendientes = [pend({ suscripcion_id: feb.id, periodo_inicio: feb.fecha_inicio, periodo_fin: feb.fecha_fin })];
    const rows = buildUpcomingMonths({ subs: [dic, { ...ene, effective: "pendiente_verificacion" }, feb], pendientes, today, months: 3, tarifa });
    expect(rows[0]).toMatchObject({ subId: "jan", estado: "en_verificacion" });
    expect(rows[1]).toMatchObject({ subId: "feb", estado: "pendiente" });
    expect(rows.map((r) => r.action.type)).toEqual(["none", "none", "none"]);
  });
  it("la verificación del mes actual bloquea solo los anticipos de esa actividad", () => {
    const pista = sub({ id: "pista", plan_id: "p", plan: { ...grupal("Pista"), categoria: "pista" } });
    const rows = buildUpcomingMonths({ subs: [{ ...dic, effective: "pendiente_verificacion" }, pista], pendientes: [], today, months: 2, tarifa });
    expect(rows.filter((r) => r.activity === "grupal").every((r) => r.action.type === "none")).toBe(true);
    expect(rows.filter((r) => r.action.type === "pay").map((r) => r.activity)).toEqual(["pista"]);
  });
  it("año bisiesto: febrero 2028 termina el 29", () => {
    const rows = buildUpcomingMonths({ subs: [sub({ id: "e28", fecha_inicio: "2028-01-01", fecha_fin: "2028-01-31" })], pendientes: [], today: "2028-01-15", months: 1, tarifa });
    expect(rows[0]).toMatchObject({ fechaInicio: "2028-02-01", fechaFin: "2028-02-29", periodo: "febrero 2028" });
  });
  it("mantiene el porcentaje de descuento sobre la tarifa del período y lo marca como estimado", () => {
    const rows = buildUpcomingMonths({ subs: [sub({ id: "dic", precio_final: 47000 })], pendientes: [], today, months: 1, tarifa });
    expect(rows[0]).toMatchObject({ amount: 50000, amountKind: "estimado" });
  });
  it("sin tarifa todavía no inventa importe", () => {
    expect(buildUpcomingMonths({ subs: [dic], pendientes: [], today, months: 1 })[0].amount).toBeNull();
  });
  it("deuda anterior de la misma actividad: se paga primero; otra actividad no se bloquea ni se mezcla", () => {
    const ases = sub({ id: "as", plan_id: AS, precio_base: 50000, precio_final: 50000, plan: { nombre: "Asesoría", categoria: "asesoria", moneda: "USD", tipo: "suscripcion", tipo_consumo: "mensual" } });
    const debt = pend({ suscripcion_id: "nov", plan_id: PL, periodo_inicio: "2026-11-01", periodo_fin: "2026-11-30", importe: 94000, saldo: 94000 });
    const rows = buildUpcomingMonths({ subs: [dic, ases], pendientes: [debt], today, months: 1, tarifa });
    expect(rows.find((r) => r.planId === PL)?.action).toEqual({ type: "anterior", label: "noviembre 2026" });
    expect(rows.find((r) => r.planId === AS)).toMatchObject({ activity: `plan:${AS}`, moneda: "USD", action: { type: "pay" } });
    expect(activityKey(dic)).toBe("grupal");
  });
  it("pago parcial de la cuota futura: nunca cobra el total", () => {
    const rows = buildUpcomingMonths({ subs: [dic, ene], pendientes: [pend({ saldo: 30000 })], today, months: 1, tarifa });
    expect(rows[0]).toMatchObject({ amount: 30000, action: { type: "coordinar", motivo: "parcial" } });
  });
  it("saldo sin consultar: no habilita el pago de la cuota existente", () => {
    const rows = buildUpcomingMonths({ subs: [dic, ene], pendientes: null, today, months: 1, tarifa });
    expect(rows[0].action).toEqual({ type: "coordinar", motivo: "incierta" });
  });
  it("sin saldo confirmado no permite adelantar meses aún sin generar", () => {
    const rows = buildUpcomingMonths({ subs: [dic], pendientes: null, today, months: 2, tarifa });
    expect(rows[0].action).toEqual({ type: "coordinar", motivo: "incierta" });
    expect(rows.some((r) => r.action.type === "pay")).toBe(false);
  });
  it("un débito de la misma actividad protege la cuota existente y los meses proyectados", () => {
    for (const subs of [[{ ...dic, autoCharge: true }, ene], [dic, { ...ene, autoCharge: true }]]) {
      const rows = buildUpcomingMonths({ subs, pendientes: [pend({})], today, months: 2, tarifa });
      expect(rows[0]).toMatchObject({ subId: "jan", amount: 80000, kind: "existente" });
      expect(rows.map((r) => r.action.type)).toEqual(["none", "none"]);
    }
  });
  it("un débito cancelado o de otra actividad no bloquea enero", () => {
    const cancelada = { ...dic, id: "vieja", autoCharge: true, cancelada_at: "2026-12-15" };
    const pista = sub({ id: "pista", plan_id: "p", autoCharge: true, plan: { ...grupal("Pista"), categoria: "pista" } });
    const rows = buildUpcomingMonths({ subs: [cancelada, pista, dic, ene], pendientes: [pend({})], today, months: 2, tarifa });
    expect(rows.filter((r) => r.action.type === "pay").map((r) => r.subId)).toEqual(["jan"]);
  });
  it("cuotas canceladas no cuentan: ni bloquean ni se reutilizan", () => {
    const rows = buildUpcomingMonths({ subs: [dic, { ...ene, cancelada_at: "2026-12-20T00:00:00Z" }], pendientes: [], today, months: 1, tarifa });
    expect(rows[0]).toMatchObject({ kind: "proyectado", planId: PL, subId: null, action: { type: "pay" } });
  });
  it("cobro automático, pausa y baja programada no se pisan", () => {
    const auto = buildUpcomingMonths({ subs: [{ ...dic, autoCharge: true }], pendientes: [], today, months: 2, tarifa });
    expect(auto.every((r) => r.estado === "automatico" && r.action.type === "none")).toBe(true);
    const pausa = sub({ id: "pa", plan_id: "p", fecha_inicio: "2027-01-01", fecha_fin: "2027-01-31", plan: { nombre: "Pausa", categoria: "pausa" } });
    const conPausa = buildUpcomingMonths({ subs: [dic, pausa], pendientes: [], today, months: 2, tarifa });
    expect(conPausa[0]).toMatchObject({ estado: "pausa", action: { type: "none" } });
    expect(conPausa[1]).toMatchObject({ fechaInicio: "2027-02-01", action: { type: "pay" } });
    expect(buildUpcomingMonths({ subs: [dic], pendientes: [], today, months: 3, tarifa, bajaDesde: "2027-01-01" })).toEqual([]);
    expect(buildUpcomingMonths({ subs: [dic], pendientes: [], today, months: 3, tarifa, bajaDesde: "2027-02-01" })).toHaveLength(1);
  });
  it("programas, clases sueltas y planes ya vencidos no generan meses", () => {
    const prog = sub({ id: "pr", plan: { nombre: "Programa", categoria: "formacion", tipo: "programa" } });
    const vieja = sub({ id: "v", effective: "finalizada", fecha_inicio: "2026-10-01", fecha_fin: "2026-10-31" });
    expect(buildUpcomingMonths({ subs: [prog, vieja], pendientes: [], today, months: 3, tarifa })).toEqual([]);
  });
  it("muestra hasta la última cuota futura que ya existe", () => {
    const mayo = { ...ene, id: "may", fecha_inicio: "2027-05-01", fecha_fin: "2027-05-31" };
    expect(upcomingMonthsNeeded([dic, mayo], today, 3)).toBe(5);
    expect(upcomingMonthsNeeded([dic], today, 3)).toBe(3);
  });
});

describe("guardas compartidas", () => {
  const s = { id: "jan", fecha_inicio: "2027-01-01", fecha_fin: "2027-01-31", effective: "pendiente" };
  it("cuota futura: solo se paga con permiso explícito y mantiene identidad, importe y período", () => {
    expect(debtPayment({ row: pend({}), sub: s, today, quoted: 80000 })).toEqual({ mode: "coordinar", motivo: "fuera_de_periodo" });
    expect(debtPayment({ row: pend({}), sub: s, today, quoted: 80000, allowFuture: true })).toEqual({ mode: "checkout" });
    expect(debtPayment({ row: pend({}), sub: s, today, quoted: 86000, allowFuture: true })).toEqual({ mode: "coordinar", motivo: "importe_distinto" });
    expect(debtPayment({ row: pend({}), sub: { ...s, id: "otra" }, today, quoted: 80000, allowFuture: true })).toEqual({ mode: "coordinar", motivo: "no_reutilizable" });
    expect(debtPayment({ row: pend({}), sub: { ...s, fecha_fin: "2026-11-30" }, today, quoted: 80000, allowFuture: true })).toEqual({ mode: "coordinar", motivo: "fuera_de_periodo" });
  });
  it("pagar un mes futuro no cierra otros pendientes", () => {
    expect(isFuturePeriod("2027-01-01", today)).toBe(true);
    expect(isFuturePeriod("2026-12-01", today)).toBe(false);
    expect(isFuturePeriod(null, today)).toBe(false);
  });
});

describe("Pausas mensuales en el portal", () => {
  const pausa = sub({
    id: "pa-ene", plan_id: "reducido", effective: "pendiente",
    plan: { nombre: "Plan reducido 50%", categoria: "pausa", moneda: "ARS" },
    fecha_inicio: "2027-01-01", fecha_fin: "2027-01-31", precio_base: 36750, precio_final: 36750,
  });
  const saldo = pend({ suscripcion_id: pausa.id, plan_id: pausa.plan_id, importe: 36750, saldo: 36750 });
  const lista = (subs: UpcomingSub[], pendientes: PendienteMensualidad[] | null = [saldo]) =>
    buildUpcomingMonths({ subs, pendientes, today, months: 3, tarifa });

  it("paga enero con el ID e importe de la pausa y mantiene febrero en espera", () => {
    const rows = lista([dic, pausa]);
    expect(rows[0]).toMatchObject({
      kind: "existente", subId: pausa.id, planId: pausa.plan_id, sourceSubId: null, amount: 36750,
      fechaInicio: pausa.fecha_inicio, fechaFin: pausa.fecha_fin, estado: "pendiente", action: { type: "pay" },
    });
    expect(rows[1]).toMatchObject({ planId: PL, action: { type: "anterior", label: "enero 2027" } });
    expect(rows.filter(r => r.action.type === "pay")).toHaveLength(1);
    expect(lista([pausa])).toHaveLength(1);
  });

  it("dos pausas conciliadas cubren enero y febrero sin ofrecer pago ni plan grupal", () => {
    const jan = { ...pausa, effective: "conciliado" };
    const feb = { ...jan, id: "pa-feb", fecha_inicio: "2027-02-01", fecha_fin: "2027-02-28" };
    const rows = lista([dic, jan, feb], []);
    expect(rows.slice(0, 2).map(r => [r.subId, r.estado, r.action.type])).toEqual([
      [jan.id, "pausa", "none"], [feb.id, "pausa", "none"],
    ]);
    expect(rows[2]).toMatchObject({ planId: PL, fechaInicio: "2027-03-01", action: { type: "pay" } });
    expect(lista([dic, ene, jan], [pend({})])[0].action.type).toBe("none");
    expect(lista([dic, { ...jan, cancelada_at: today }], [])[0]).toMatchObject({ planId: PL, action: { type: "pay" } });
  });

  it("la pausa no se duplica con dos actividades, ni se paga sin saldo confirmado o con conflicto", () => {
    const pista = sub({ id: "pista", plan_id: "pista", plan: { nombre: "Pista", categoria: "pista" } });
    const rows = lista([pista, dic, pausa]);
    expect(rows.filter(r => r.fechaInicio === pausa.fecha_inicio)).toHaveLength(1);
    expect(rows.filter(r => r.action.type === "pay").map(r => r.subId)).toEqual([pausa.id]);
    for (const pendientes of [null, [], [{ ...saldo, saldo: 20000 }], [{ ...saldo, importe: 40000, saldo: 40000 }]]) {
      expect(lista([dic, pausa], pendientes)[0].action.type).toBe("coordinar");
    }
    expect(lista([dic, pausa, ene])[0].action.type).toBe("coordinar");
    expect(lista([dic, { ...pausa, effective: "pendiente_verificacion" }])[0].action.type).toBe("none");
    expect(lista([{ ...dic, autoCharge: true }, pausa])[0].action.type).toBe("none");
  });
});
