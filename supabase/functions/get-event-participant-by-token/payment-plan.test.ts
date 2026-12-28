import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildPaymentPlan, isJanuaryCamp, type PlanInput } from "./payment-plan.ts";

const base = (over: Partial<PlanInput> = {}, res: Record<string, unknown> = {}): PlanInput => ({
  reservation: { id: "r1", reservation_status: "confirmada", payment_status: "parcial", amount_total: 1070000, amount_paid: 454715, balance_due: 615285, currency_snapshot: "ARS", moneda: "ARS", cancelled_at: null, terminos_pendientes: false, ...res } as PlanInput["reservation"],
  installments: [
    { id: "i2", installment_number: 2, label: "Segunda cuota", installment_type: "cuota", amount: 374500, paid_amount: 0, balance_due: 374500, due_date: "2027-01-10", status: "pendiente" },
    { id: "i0", installment_number: 0, label: "Seña", installment_type: "sena", amount: 321000, paid_amount: 321000, balance_due: 0, due_date: "2026-12-10", status: "pagada" },
    { id: "i1", installment_number: 1, label: "Primera cuota", installment_type: "cuota", amount: 374500, paid_amount: 133715, balance_due: 240785, due_date: "2026-12-15", status: "parcial" },
  ],
  payments: [{ id: "p1", amount: 454715, currency: "ARS", payment_method: "transferencia", status: "validado", payment_date: "2026-12-10", anulado_at: null }],
  creditPaymentIds: ["p1"],
  addons: [],
  controlled: true, nativeFlow: true, mpEnabled: true, transferBlocked: false, effectiveBalance: 615285, today: "2026-12-28",
  ...over,
});

Deno.test("crédito ya aplicado: seña y cuotas con original, abonado y saldo; paga la primera pendiente", () => {
  const p = buildPaymentPlan(base());
  assertEquals(p.installments.map((x) => [x.label, x.amount, x.paid, x.balance, x.status]), [
    ["Seña", 321000, 321000, 0, "pagada"], ["Primera cuota", 374500, 133715, 240785, "parcial"], ["Segunda cuota", 374500, 0, 374500, "pendiente"],
  ]);
  assertEquals([p.total, p.paid, p.balance, p.plan_balance, p.plan_matches_balance], [1070000, 454715, 615285, 615285, true]);
  assertEquals([p.credit_applied_total, p.payments[0].method], [454715, "credito"]);
  assertEquals(p.pay, { can_pay: true, blocker: null, mp: true, transfer: true, next: { installment_number: 1, label: "Primera cuota", amount: 240785 } });
  assertEquals(p.installments[1].overdue, true);
});

Deno.test("pago informado queda en revisión y no descuenta saldo ni se cuenta como abonado", () => {
  const p = buildPaymentPlan(base({ payments: [...base().payments, { id: "p2", amount: 240785, payment_method: "transferencia", status: "informado", payment_date: "2026-12-27" }, { id: "p3", amount: 5, status: "validado", anulado_at: "2026-12-01" }] }));
  assertEquals([p.pending_review_total, p.balance, p.paid, p.payments.length], [240785, 615285, 454715, 2]);
});

Deno.test("no habilita pagos: condiciones pendientes, cancelada, expirada, saldo 0, circuito cerrado o sin verificar", () => {
  const b = (o: Partial<PlanInput>, r: Record<string, unknown> = {}) => { const p = buildPaymentPlan(base(o, r)); return [p.pay.blocker, p.pay.can_pay, p.pay.mp, p.pay.transfer, p.pay.next]; };
  assertEquals(b({}, { terminos_pendientes: true }), ["terms_pending", false, false, false, null]);
  assertEquals(b({}, { reservation_status: "cancelada" }), ["cancelled", false, false, false, null]);
  assertEquals(b({}, { cancelled_at: "2026-12-01" }), ["cancelled", false, false, false, null]);
  assertEquals(b({}, { reservation_status: "expirada" }), ["cancelled", false, false, false, null]);
  assertEquals(b({ effectiveBalance: 0 }), ["no_balance", false, false, false, null]);
  assertEquals(b({}, { balance_due: 0 }), ["no_balance", false, false, false, null]);
  assertEquals(b({ nativeFlow: false }), ["closed", false, false, false, null]);
  assertEquals(b({ nativeFlow: null }), ["closed", false, false, false, null]);
  assertEquals(b({ transferBlocked: true }), ["agreement_pending", false, false, false, null]);
  assertEquals(b({ transferBlocked: null }), ["unverified", false, false, false, null]);
  assertEquals(b({}, { currency_snapshot: "EUR" }), ["foreign_currency", false, false, false, null]);
});

Deno.test("Mercado Pago cerrado o sin verificar deja solo la transferencia", () => {
  for (const mpEnabled of [false, null]) {
    const p = buildPaymentPlan(base({ mpEnabled }));
    assertEquals([p.pay.can_pay, p.pay.mp, p.pay.transfer], [true, false, true]);
  }
});

Deno.test("sin plan no inventa cuotas: se paga el saldo; cuotas anuladas no aparecen; vencida no se marca en canceladas", () => {
  const p = buildPaymentPlan(base({ installments: [] }));
  assertEquals([p.has_plan, p.installments.length, p.pay.next], [false, 0, { installment_number: null, label: "Saldo", amount: 615285 }]);
  const q = buildPaymentPlan(base({ installments: [...base().installments, { id: "x", installment_number: 3, amount: 9, status: "anulada" }] }));
  assertEquals(q.installments.length, 3);
  const c = buildPaymentPlan(base({}, { reservation_status: "cancelada" }));
  assertEquals(c.installments.some((x) => x.overdue), false);
});

Deno.test("cuota bonificada no deja saldo y el importe a pagar nunca supera el saldo de la reserva", () => {
  const p = buildPaymentPlan(base({ effectiveBalance: 100000, installments: [{ id: "a", installment_number: 0, amount: 50, status: "condonada", condoned_amount: 50, balance_due: 50 }, { id: "b", installment_number: 1, amount: 240785, balance_due: 240785, status: "pendiente", due_date: "2027-01-10" }] }));
  assertEquals([p.installments[0].balance, p.pay.next, p.plan_matches_balance], [0, { installment_number: 1, label: "Cuota 1", amount: 100000 }, false]);
});

Deno.test("un comprobante informado no descuenta saldo ni habilita otro cobro", () => {
  const p = buildPaymentPlan(base({ payments: [{ amount: 1200, status: "informado" }] }));
  assertEquals([p.pending_review_total, p.pay.blocker, p.pay.next, p.pay.mp, p.pay.transfer], [1200, "review", null, false, false]);
  assertEquals(buildPaymentPlan(base({ effectiveBalance: null })).pay.can_pay, false);
});

Deno.test("enlace de enero: incluye los dos camps, conserva la seña cero y excluye otros viajes", () => {
  assertEquals(isJanuaryCamp("408a8eb8-fb62-4a50-ad6d-040bd5716797"), true);
  assertEquals(isJanuaryCamp("5380df24-6bbf-4d25-81cd-a1ab2b41bd94"), true);
  assertEquals(isJanuaryCamp("otro"), false);
  const p = buildPaymentPlan(base({ installments: [{ id: "s", installment_number: 0, label: "Seña", status: "parcial", amount: 200, balance_due: 50 }] }));
  assertEquals(p.pay.next, { installment_number: 0, label: "Seña", amount: 50 });
});
