import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { getAccessPermissions } from "./subscriptionStatus";
import { getHomePaymentNotice, hasChargeableMonthly, hasFullScholarship, type NoticeSub } from "./studentPaymentNotice";

// "Hoy" = 09/12/2026 (fuera de la gracia del día 1 al 5).
beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0)); });
afterAll(() => { vi.useRealTimers(); });

const sub = (o: Partial<NoticeSub>): NoticeSub => ({
  estado: "pendiente", fecha_inicio: "2026-12-01", fecha_fin: "2026-12-31",
  cancelada_at: null, cancelada_motivo: null, mp_status: null, origen_registro: "renovacion_pendiente",
  precio_base: 94000, precio_final: 94000, ...o,
});
const notice = (subs: NoticeSub[], fullScholarship = false, esStaff = false) =>
  getHomePaymentNotice({ perms: getAccessPermissions(subs), subs, fullScholarship, esStaff });

const novPaga = sub({ estado: "finalizada", fecha_inicio: "2026-11-01", fecha_fin: "2026-11-30", origen_registro: "cargado_admin", precio_final: 74802 });
const cancelada = sub({ estado: "cancelada", cancelada_at: "2026-12-08T20:44:27Z", cancelada_motivo: "Mensualidad improcedente por exención de staff", fecha_inicio: "2026-08-01", fecha_fin: "2026-08-31", precio_final: 83500 });
const beca100 = [{ activo: true, fecha_inicio: "2026-02-28", fecha_fin: null, descuentos: { activo: true, tipo: "porcentaje", valor: 100 } }];

describe("beca total vigente", () => {
  it("reconoce la beca 100% vigente y no la parcial ni la vencida", () => {
    expect(hasFullScholarship(beca100, "2026-12-09")).toBe(true);
    expect(hasFullScholarship([{ ...beca100[0], descuentos: { activo: true, tipo: "porcentaje", valor: 50 } }], "2026-12-09")).toBe(false);
    expect(hasFullScholarship([{ ...beca100[0], fecha_fin: "2026-11-30" }], "2026-12-09")).toBe(false);
    expect(hasFullScholarship([{ ...beca100[0], activo: false }], "2026-12-09")).toBe(false);
  });
});

describe("aviso de pago del inicio", () => {
  it("staff con beca 100%, canceladas y finalizada saldada: sin aviso", () => {
    const subs = [novPaga, cancelada];
    expect(hasChargeableMonthly(subs)).toBe(false);
    expect(notice(subs, true, true)).toBeNull();
  });

  it("alumno con beca 100% y mensualidad en $0 pendiente: no se le pide pagar", () => {
    const subs = [sub({ fecha_inicio: "2026-11-01", fecha_fin: "2026-11-30", precio_base: 1, precio_final: 0 })];
    expect(hasChargeableMonthly(subs)).toBe(false);
    expect(notice(subs, true)?.kind).toBe("beca");
  });

  it("deuda genuina anterior a la beca sigue mostrando el pago", () => {
    const subs = [sub({ estado: "vencida", fecha_inicio: "2026-01-01", fecha_fin: "2026-01-31", origen_registro: null, precio_final: 60000 })];
    expect(notice(subs, true)?.kind).toBe("pago");
    expect(notice(subs, true, true)?.kind).toBe("pago");
  });

  it("beca parcial con mensualidad pendiente conserva el cobro", () => {
    const n = notice([sub({ precio_base: 94000, precio_final: 47000 }), novPaga]);
    expect(n?.kind).toBe("pago");
    expect(n?.title).toBe("Acceso pausado por pago pendiente");
  });

  it("mensualidad paga y vigente: sin aviso", () => {
    expect(notice([sub({ estado: "activa", origen_registro: "cargado_admin" })])).toBeNull();
  });

  it("solo períodos saldados o cancelados, sin beca: invita a elegir plan, no a pagar", () => {
    const n = notice([novPaga, cancelada]);
    expect(n?.kind).toBe("sin_plan");
    expect(n?.title).toBe("Sin plan activo");
  });
});
