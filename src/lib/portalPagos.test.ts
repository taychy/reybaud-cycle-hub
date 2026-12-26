import { describe, expect, it } from "vitest";
import {
  accessSummary, catalogPriceUnit, formatPeriodo, installmentNote, isOfferedToStudent, openPlanIds,
  debtPayment, isManagedContract, offersInstallments, parsePortalAction, pendienteAnchor, paymentStanding, realPendientes, resolvePortalAction, vencimientoLabel,
  type PendienteMensualidad,
} from "./portalPagos";
import { getSafeReturnTo } from "./pendingOtp";
import { buildReminderEmail, claimablePendientes, isScheduledWindow, reminderDates, testDebtFixture } from "../../supabase/functions/send-monthly-plan-changes-reminder/template";

const pend = (o: Partial<PendienteMensualidad>): PendienteMensualidad => ({
  suscripcion_id: "11111111-1111-4111-8111-111111111111", plan_id: "p", plan_nombre: "Grupal 1x por semana",
  periodo_inicio: "2026-11-01", periodo_fin: "2026-11-30", importe: 60000, saldo: 60000, moneda: "ARS",
  estado: "vencida", es_historica: false, ...o,
});

describe("enlaces del mail → portal", () => {
  it("conserva destino y acción al pasar por el ingreso", () => {
    for (const a of ["gestionar", "cambiar-plan", "pausa", "baja"]) {
      const target = `/alumno/pagos?action=${a}`;
      expect(getSafeReturnTo(target)).toBe(target);
      expect(parsePortalAction(new URL(target, "https://x").search).action).toBe(a);
    }
    const pay = "/alumno/pagos?action=pagar&sub=11111111-1111-4111-8111-111111111111";
    expect(getSafeReturnTo(pay)).toBe(pay);
    expect(parsePortalAction("?action=pagar&sub=11111111-1111-4111-8111-111111111111"))
      .toEqual({ action: "pagar", subId: "11111111-1111-4111-8111-111111111111" });
  });
  it("descarta destinos externos y acciones o identificadores inválidos", () => {
    expect(getSafeReturnTo("//evil.com/alumno/pagos")).toBeNull();
    expect(getSafeReturnTo("https://evil.com")).toBeNull();
    expect(parsePortalAction("?action=borrar").action).toBeNull();
    expect(parsePortalAction("?action=pagar&sub=1%20or%201").subId).toBeNull();
    expect(parsePortalAction("?action=baja&sub=11111111-1111-4111-8111-111111111111").subId).toBeNull();
  });
  it("con plan vigente abre la gestión correcta", () => {
    const ctx = { hasManageablePlan: true, onPausa: false, pendingCount: 0 };
    expect(resolvePortalAction("cambiar-plan", ctx).kind).toBe("open-change-plan");
    expect(resolvePortalAction("pausa", ctx).kind).toBe("go-pausa");
    expect(resolvePortalAction("gestionar", ctx).kind).toBe("show-options");
    expect(resolvePortalAction("baja", ctx).kind).toBe("open-baja");
  });
  it("sin plan vigente explica y ofrece un paso válido, sin éxito ficticio", () => {
    const ctx = { hasManageablePlan: false, onPausa: false, pendingCount: 0 };
    for (const a of ["cambiar-plan", "pausa"] as const) {
      const step = resolvePortalAction(a, ctx);
      expect(step.kind).toBe("notice");
      if (step.kind === "notice") { expect(step.offerPlans).toBe(true); expect(step.body.length).toBeGreaterThan(20); }
    }
    expect(resolvePortalAction("gestionar", ctx).kind).toBe("none");
    expect(resolvePortalAction(null, ctx).kind).toBe("none");
  });
  it("en pausa no ofrece otra pausa ni un cambio de plan", () => {
    const ctx = { hasManageablePlan: true, onPausa: true, pendingCount: 0 };
    expect(resolvePortalAction("pausa", ctx).kind).toBe("notice");
    expect(resolvePortalAction("cambiar-plan", ctx).kind).toBe("notice");
  });
});

describe("estado de pagos", () => {
  it("deuda canónica y parcial: se muestra el saldo real", () => {
    const rows = [pend({}), pend({ suscripcion_id: "2", saldo: 40000 })];
    expect(paymentStanding({ pendientes: rows, activePlans: [] })).toBe("pendiente");
    expect(realPendientes(rows).map((r) => r.saldo)).toEqual([60000, 40000]);
  });
  it("cancelada o cubierta (saldo 0) no es deuda", () => {
    expect(paymentStanding({ pendientes: [pend({ saldo: 0 })], activePlans: [{ precio: 73500 }] })).toBe("al_dia");
  });
  it("beca 100 %: bonificado, no al día ni pendiente", () => {
    expect(paymentStanding({ pendientes: [], activePlans: [{ precio: 0 }] })).toBe("bonificado");
  });
  it("sin plan vigente y sin deuda", () => {
    expect(paymentStanding({ pendientes: [], activePlans: [] })).toBe("sin_plan");
  });
  it("un saldo antiguo real sigue siendo pendiente: nunca al día ni sin pendientes", () => {
    const rows = [pend({ es_historica: true, periodo_inicio: "2026-03-01", periodo_fin: "2026-03-31" })];
    expect(paymentStanding({ pendientes: rows, activePlans: [] })).toBe("pendiente");
    expect(paymentStanding({ pendientes: rows, activePlans: [{ precio: 73500 }] })).toBe("pendiente");
    expect(realPendientes(rows)).toHaveLength(1);
  });
  it("si no se pudo consultar, no afirma nada", () => {
    expect(paymentStanding({ pendientes: null, activePlans: [{ precio: 1 }] })).toBe("desconocido");
  });
  it("período y vencimiento sin deriva de fecha", () => {
    expect(formatPeriodo("2026-11-01", "2026-11-30")).toBe("noviembre 2026");
    expect(formatPeriodo("2026-10-17", "2026-12-05")).toBe("17/10/26 al 05/12/26");
    expect(vencimientoLabel("2026-11-30", "2026-12-25")).toBe("Venció el 30/11/26");
    expect(vencimientoLabel("2026-12-31", "2026-12-25")).toBe("Vence el 31/12/26");
  });
});

describe("catálogo", () => {
  const none = { everPlanIds: new Set<string>(), openPlanIds: new Set<string>() };
  const day = "2026-12-25";
  const mensual = { id: "m", nombre: "Grupal 1x por semana", categoria: "grupal", tipo: "suscripcion", activo: true, visibilidad: "visible" };
  const test = { id: "t", nombre: "Plan test", categoria: "otro", tipo: "suscripcion", activo: true, visibilidad: "visible" };
  const cohorteCerrada = { id: "c", nombre: "Programa Iniciación 2026/3", categoria: "formacion", tipo: "programa", activo: true, visibilidad: "oculto", es_programa_cerrado: true, fecha_fin_inscripcion: "2026-10-23", fecha_cierre_inscripcion: "2026-10-30" };
  const cohorteAbierta = { id: "a", nombre: "Programa Iniciación 2027/1", categoria: "formacion", tipo: "programa", activo: true, visibilidad: "visible", fecha_inicio_inscripcion: "2026-12-01", fecha_fin_inscripcion: "2027-01-15" };
  const oculto = { id: "o", nombre: "Asesoría Personalizada Team", categoria: "asesoria", tipo: "suscripcion", activo: true, visibilidad: "oculto" };
  const pausa = { id: "r", nombre: "Plan reducido 50%", categoria: "pausa", tipo: "suscripcion", activo: true, visibilidad: "visible" };

  it("ofrece mensualidades, pausa y programas con inscripción abierta", () => {
    expect(isOfferedToStudent(mensual, none, day)).toBe(true);
    expect(isOfferedToStudent(pausa, none, day)).toBe(true);
    expect(isOfferedToStudent(cohorteAbierta, none, day)).toBe(true);
  });
  it("no ofrece planes de prueba ni programas con inscripción terminada, aunque estén en el historial", () => {
    const hist = { everPlanIds: new Set(["t", "c"]), openPlanIds: openPlanIds([
      { plan_id: "t", estado: "cancelada", cancelada_at: "2026-09-30" },
      { plan_id: "t", estado: "finalizada" },
      { plan_id: "c", estado: "cancelada", cancelada_at: "2026-11-01" },
    ]) };
    expect(isOfferedToStudent(test, hist, day)).toBe(false);
    expect(isOfferedToStudent(cohorteCerrada, hist, day)).toBe(false);
    expect(isOfferedToStudent(test, none, day)).toBe(false);
  });
  it("un contrato abierto no vuelve oferta a una cohorte cerrada: se gestiona aparte, y el plan de prueba nunca", () => {
    const own = { everPlanIds: new Set(["c", "t"]), openPlanIds: openPlanIds([{ plan_id: "c", estado: "vencida" }, { plan_id: "t", estado: "pendiente" }]) };
    expect(isOfferedToStudent(cohorteCerrada, own, day)).toBe(false);
    expect(isOfferedToStudent(test, own, day)).toBe(false);
    expect(isManagedContract(cohorteCerrada, own, "c")).toBe(true);
    expect(isManagedContract(cohorteCerrada, own, null)).toBe(false);
    expect(isManagedContract(cohorteCerrada, { openPlanIds: new Set() }, "c")).toBe(false);
    expect(isManagedContract(test, own, "t")).toBe(false);
  });
  it("un plan oculto se sigue ofreciendo para renovar a quien ya lo tuvo", () => {
    expect(isOfferedToStudent(oculto, none, day)).toBe(false);
    expect(isOfferedToStudent(oculto, { everPlanIds: new Set(["o"]), openPlanIds: new Set() }, day)).toBe(true);
  });
  it("las clases personalizadas y los programas no se rotulan /mes", () => {
    expect(catalogPriceUnit({ tipo: "suscripcion", frecuencia: "mensual", tipo_consumo: "mensual" })).toBe("/mes");
    expect(catalogPriceUnit({ tipo: "suscripcion", frecuencia: "personalizada", tipo_consumo: "mensual" })).toBe("por clase / sesión");
    expect(catalogPriceUnit({ tipo: "suscripcion", frecuencia: "personalizada", tipo_consumo: "bono" })).toBe("por clase / sesión");
    expect(catalogPriceUnit({ tipo: "programa", frecuencia: "unico" })).toBeNull();
  });
  it("beca 100 %: sin cuotas que pagar; descuento parcial no muestra una cuota sin descuento", () => {
    const prog = { tipo: "programa", cuotas_cantidad: 2, cuota_valor: 82500 };
    expect(installmentNote(prog, { base: 175000, final: 175000 })).toEqual({ kind: "cuotas", cantidad: 2, valor: 82500 });
    expect(installmentNote(prog, { base: 175000, final: 0 })).toEqual({ kind: "bonificado" });
    expect(installmentNote(prog, { base: 175000, final: 87500 })).toEqual({ kind: "coordinar", cantidad: 2 });
    expect(installmentNote({ tipo: "suscripcion" }, { base: 73500, final: 0 })).toEqual({ kind: "bonificado" });
    expect(installmentNote({ tipo: "suscripcion" }, { base: 73500, final: 73500 })).toBeNull();
  });
  it("el plan reducido aclara qué acceso mantiene", () => {
    const s = accessSummary({ acceso_whatsapp: true, acceso_entrenamientos: false });
    expect(s.mantiene).toEqual(["grupos de WhatsApp y tu lugar en la escuela"]);
    expect(s.noIncluye).toEqual(["entrenamientos y clases"]);
  });
});

describe("mail del recordatorio mensual", () => {
  const now = new Date("2026-12-25T13:00:00Z");
  const base = { nombre: "Ana <b>", now, appUrl: "https://reybaud-app.com/" };
  it("fecha límite y mes dinámicos en Buenos Aires", () => {
    expect(reminderDates(now)).toMatchObject({ deadlineText: "lunes 28/12", nextMonth: "enero 2027", runTag: "2026-12" });
    expect(reminderDates(new Date("2027-03-25T13:00:00Z"))).toMatchObject({ deadlineText: "domingo 28/03", nextMonth: "abril 2027" });
    // 1/2 01:30 UTC todavía es 31/1 en Buenos Aires: el 28 ya pasó, se usa el de febrero.
    expect(reminderDates(new Date("2027-02-01T01:30:00Z"))).toMatchObject({ deadlineText: "domingo 28/02", nextMonth: "marzo 2027" });
  });
  it("sin deuda: no reclama nada ni se contradice", () => {
    const { html, subject, debtCount } = buildReminderEmail({ ...base, hasPlan: true, pendientes: [] });
    expect(debtCount).toBe(0);
    expect(html).not.toMatch(/pendiente/i);
    expect(html).not.toMatch(/renovación automática/i);
    expect(html).not.toMatch(/no requiere que hagas nada/i);
    expect(subject).toBe("Tu plan de enero: cambios, pausas o bajas hasta el lunes 28/12");
    expect(html).toContain("Hola Ana:");
    expect(html).not.toContain("<b>");
  });
  it("una acción principal y secundarias claras, con ayuda por WhatsApp", () => {
    const { html } = buildReminderEmail({ ...base, hasPlan: true });
    expect(html.match(/Gestionar mi plan/g)).toHaveLength(1);
    for (const a of ["gestionar", "cambiar-plan", "pausa", "baja"]) expect(html).toContain(`https://reybaud-app.com/alumno/pagos?action=${a}`);
    expect(html).toContain("Solicitar baja de la escuela");
    expect(html).toContain("https://wa.me/5491140312299");
    expect(html).not.toMatch(/[¡!]{2,}|[¿?]{2,}/);
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  });
  it("con saldo real: período, importe, moneda y enlace al pendiente concreto", () => {
    const rows = [
      pend({ saldo: 40000 }),
      pend({ suscripcion_id: "22222222-2222-4222-8222-222222222222", es_historica: true, periodo_inicio: "2026-03-01", periodo_fin: "2026-03-31" }),
      pend({ suscripcion_id: "z", saldo: 0 }),
      pend({ suscripcion_id: "sin-periodo", periodo_inicio: null }),
      pend({ suscripcion_id: "sin-fin", periodo_fin: null }),
      pend({ suscripcion_id: "usd", moneda: "USD" }),
      pend({ suscripcion_id: "sin-moneda", moneda: null }),
    ];
    expect(claimablePendientes(rows)).toHaveLength(2);
    const { html, debtCount } = buildReminderEmail({ ...base, hasPlan: true, pendientes: rows });
    expect(debtCount).toBe(2);
    expect(html).toContain("Tenés mensualidades pendientes");
    expect(html).toContain("marzo 2026");
    expect(html).toContain("$ 40.000 ARS");
    expect(html).toContain("action=pagar&amp;sub=22222222-2222-4222-8222-222222222222");
    expect(html).not.toContain("sub=usd");
    expect(html).not.toContain("sub=sin-periodo");
    expect(html.match(/Ver este pendiente/g)).toHaveLength(2);
    expect(html).toContain("noviembre 2026");
    expect(html).toContain("action=pagar&amp;sub=11111111-1111-4111-8111-111111111111");
  });
  it("moneda extranjera o sin moneda no se reclama por mail", () => {
    const { html, debtCount } = buildReminderEmail({ ...base, hasPlan: true, pendientes: [pend({ saldo: 75, moneda: "USD" })] });
    expect(debtCount).toBe(0);
    expect(html).not.toContain("pendiente");
  });
  it("sin plan vigente no inventa una fecha límite para elegir plan", () => {
    const { html, subject } = buildReminderEmail({ ...base, hasPlan: false });
    expect(html).not.toMatch(/elegir tu plan desde la app hasta/);
    expect(subject).toBe("Tus opciones para entrenar en enero 2027");
    expect(html).toContain("Ver planes y pagos");
    expect(html).not.toContain("Gestionar mi plan");
    expect(html).toContain("action=gestionar");
    expect(html).toContain("Necesitás ayuda?");
    expect(html).not.toContain("¿Necesitás ayuda?");
  });
  it("la tarea programada solo corre el día 25 a las 10 h de Buenos Aires", () => {
    expect(isScheduledWindow(new Date("2026-12-25T13:00:05Z"))).toBe(true);
    expect(isScheduledWindow(new Date("2026-12-25T13:59:59Z"))).toBe(true);
    expect(isScheduledWindow(new Date("2026-12-25T14:00:00Z"))).toBe(false);
    expect(isScheduledWindow(new Date("2026-12-25T12:59:59Z"))).toBe(false);
    expect(isScheduledWindow(new Date("2026-12-26T13:00:00Z"))).toBe(false);
  });
  it("sin plan vigente no promete continuidad ni ofrece pausar o cambiar", () => {
    const { html } = buildReminderEmail({ ...base, hasPlan: false });
    expect(html).toContain("no vemos un plan vigente");
    expect(html).not.toContain("action=pausa");
    expect(html).not.toContain("action=cambiar-plan");
    expect(html).toContain("action=baja");
  });
});

describe("pago de un pendiente desde el portal", () => {
  const today = "2026-11-15";
  const row = pend({ suscripcion_id: "s1", periodo_inicio: "2026-11-01", periodo_fin: "2026-11-30", importe: 60000, saldo: 60000 });
  const sub = { id: "s1", cancelada_at: null, fecha_inicio: "2026-11-01", fecha_fin: "2026-11-30", effective: "pendiente" };
  const motivo = (o: Partial<Parameters<typeof debtPayment>[0]>) => {
    const r = debtPayment({ row, sub, today, quoted: 60000, ...o });
    return r.mode === "checkout" ? "checkout" : r.motivo;
  };
  it("abre el pago solo con misma suscripción, período vigente, saldo total y cotización igual", () => {
    expect(motivo({})).toBe("checkout");
  });
  it("saldo parcial: nunca cobra el total", () => {
    expect(motivo({ row: { ...row, saldo: 40000 }, quoted: 60000 })).toBe("parcial");
    expect(motivo({ row: { ...row, saldo: 40000 }, quoted: 40000 })).toBe("parcial");
  });
  it("período vencido o futuro: no renueva otro período", () => {
    expect(motivo({ today: "2026-12-02" })).toBe("fuera_de_periodo");
    expect(motivo({ today: "2026-10-31" })).toBe("fuera_de_periodo");
    expect(motivo({ sub: { ...sub, fecha_fin: null } })).toBe("fuera_de_periodo");
    expect(motivo({ row: { ...row, periodo_inicio: "2026-10-01", periodo_fin: "2026-10-31" } })).toBe("fuera_de_periodo");
  });
  it("otra suscripción, vencida, cancelada o en verificación: no reutilizable", () => {
    expect(motivo({ sub: { ...sub, id: "s2" } })).toBe("no_reutilizable");
    expect(motivo({ sub: { ...sub, effective: "vencida" } })).toBe("no_reutilizable");
    expect(motivo({ sub: { ...sub, effective: "pago_pendiente" } })).toBe("no_reutilizable");
    expect(motivo({ sub: { ...sub, cancelada_at: "2026-11-02" } })).toBe("no_reutilizable");
    expect(motivo({ sub: null })).toBe("no_reutilizable");
  });
  it("cotización distinta o sin confirmar: no abre el pago", () => {
    expect(motivo({ quoted: 73500 })).toBe("importe_distinto");
    expect(motivo({ quoted: null })).toBe("importe_distinto");
  });
  it("ya cubierta o consulta fallida: no afirma ni cobra", () => {
    expect(motivo({ row: undefined })).toBe("cubierta");
    expect(motivo({ row: { ...row, saldo: 0 } })).toBe("cubierta");
    expect(motivo({ row: null })).toBe("incierta");
  });
});

describe("cuotas y descuento", () => {
  const prog = { tipo: "programa", cuotas_cantidad: 3, cuota_valor: 100000 };
  it("solo ofrece cuotas cuando el valor de cuota corresponde al precio final", () => {
    expect(offersInstallments(prog, { base: 300000, final: 300000 })).toBe(true);
    expect(offersInstallments(prog, { base: 300000, final: 240000 })).toBe(false);
    expect(offersInstallments(prog, { base: 300000, final: 0 })).toBe(false);
    expect(offersInstallments({ tipo: "suscripcion" }, { base: 1, final: 1 })).toBe(false);
  });
});

describe("mail → portal: pendiente exacto", () => {
  const ctx = { hasManageablePlan: true, onPausa: false, pendingCount: 2 };
  const A = "11111111-1111-4111-8111-111111111111";
  it("con varias deudas lleva al ítem nombrado y solo lo muestra", () => {
    const step = resolvePortalAction("pagar", { ...ctx, subRequested: true, subFound: true });
    expect(step.kind).toBe("show-pending");
    expect(pendienteAnchor(A)).toBe(`pendiente-${A}`);
  });
  it("pendiente ya saldado o ajeno: avisa sin exponer nada ni abrir otro", () => {
    for (const pendingCount of [0, 2]) {
      const step = resolvePortalAction("pagar", { ...ctx, pendingCount, subRequested: true, subFound: false });
      expect(step.kind).toBe("notice");
      if (step.kind === "notice") {
        expect(step.offerPlans).toBe(false);
        expect(step.title + step.body).not.toMatch(/\$|ARS|otra persona|ajen/i);
      }
    }
  });
  it("sin identificador o sin poder consultar, muestra el estado de pagos sin afirmar nada", () => {
    expect(resolvePortalAction("pagar", ctx).kind).toBe("show-pending");
    expect(resolvePortalAction("pagar", { ...ctx, subRequested: true, subFound: null }).kind).toBe("show-pending");
  });
  it("un identificador mal formado no llega al portal", () => {
    expect(parsePortalAction("?action=pagar&sub=1%20or%201=1").subId).toBeNull();
    expect(parsePortalAction("?action=baja&sub=" + A).subId).toBeNull();
  });
});

describe("simulador del mail de prueba", () => {
  it("la deuda de prueba pasa los mismos filtros y aparece con período, ARS y su enlace", () => {
    for (const iso of ["2026-12-26T15:00:00Z", "2027-02-10T15:00:00Z", "2027-01-01T01:00:00Z"]) {
      const now = new Date(iso);
      const rows = testDebtFixture(now);
      expect(claimablePendientes(rows)).toHaveLength(1);
      expect(rows[0].periodo_fin).toMatch(/^\d{4}-\d{2}-(28|29|30|31)$/);
      const { html, debtCount } = buildReminderEmail({ nombre: "Prueba", now, appUrl: "https://app.test", hasPlan: true, pendientes: rows });
      expect(debtCount).toBe(1);
      expect(html).toContain("action=pagar&amp;sub=00000000-0000-0000-0000-000000000000");
      expect(html).toContain("ARS");
    }
    expect(testDebtFixture(new Date("2027-01-01T01:00:00Z"))[0].periodo_inicio).toBe("2026-12-01");
  });
  it("sin deuda de prueba no hay bloque de deuda", () => {
    const { html, debtCount } = buildReminderEmail({ nombre: "Prueba", now: new Date("2026-12-26T15:00:00Z"), appUrl: "https://app.test", hasPlan: true, pendientes: [] });
    expect(debtCount).toBe(0);
    expect(html).not.toContain("action=pagar");
  });
});
