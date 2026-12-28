// Plan de pagos que ve el titular desde su enlace privado de reserva.
// Función pura: recibe filas ya leídas por el servidor y decide qué se muestra y qué se puede pagar.
// Nunca devuelve comprobantes, referencias bancarias ni datos de otras reservas.

// Mismo alcance que los dos viajes de enero. No importar condiciones en borrador en la vista pública.
export const isJanuaryCamp = (eventId: string) =>
  eventId === "408a8eb8-fb62-4a50-ad6d-040bd5716797" || eventId === "5380df24-6bbf-4d25-81cd-a1ab2b41bd94";

export type PlanInput = {
  reservation: {
    id: string;
    reservation_status: string | null;
    payment_status: string | null;
    amount_total: number | null;
    amount_paid: number | null;
    balance_due: number | null;
    currency_snapshot: string | null;
    moneda: string | null;
    cancelled_at: string | null;
    terminos_pendientes: boolean | null;
  };
  installments: Array<Record<string, any>>;
  payments: Array<Record<string, any>>;
  creditPaymentIds: string[];
  addons: Array<{ nombre: string; cantidad: number; subtotal: number }>;
  /** Viaje con cupo controlado (pool compartido). */
  controlled: boolean;
  /** null = no se pudo verificar: se trata como cerrado. */
  nativeFlow: boolean | null;
  mpEnabled: boolean | null;
  transferBlocked: boolean | null;
  effectiveBalance: number | null;
  /** Fecha de hoy en Buenos Aires, AAAA-MM-DD. */
  today: string;
};

export type PayBlocker =
  | "review" | "cancelled" | "no_balance" | "terms_pending" | "closed" | "agreement_pending" | "unverified" | "foreign_currency";

const CLOSED_STATUS = ["cancelada", "rechazada", "expirada", "vencida"];
const DONE_INSTALLMENT = ["pagada", "condonada", "anulada"];
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildPaymentPlan(i: PlanInput) {
  const r = i.reservation;
  const currency = String(r.currency_snapshot || r.moneda || "ARS").toUpperCase();
  const total = num(r.amount_total);
  const paid = num(r.amount_paid);
  const status = String(r.reservation_status || "");
  const cancelled = !!r.cancelled_at || CLOSED_STATUS.includes(status) || status.startsWith("cancel");
  let balance = Math.max(0, r.balance_due != null ? num(r.balance_due) : total - paid);
  if (i.effectiveBalance != null) balance = Math.min(balance, Math.max(0, num(i.effectiveBalance)));
  balance = r2(balance);

  const installments = i.installments
    .filter((x) => String(x.status || "") !== "anulada")
    .sort((a, b) =>
      num(a.sort_order ?? a.installment_number) - num(b.sort_order ?? b.installment_number) ||
      String(a.due_date || "9999").localeCompare(String(b.due_date || "9999")) ||
      num(a.installment_number) - num(b.installment_number))
    .map((x) => {
      const st = String(x.status || "pendiente");
      const amount = num(x.amount);
      const instPaid = num(x.paid_amount);
      const condoned = num(x.condoned_amount);
      const pending = DONE_INSTALLMENT.includes(st)
        ? 0
        : r2(Math.max(0, x.balance_due != null ? num(x.balance_due) : amount - instPaid - condoned));
      const originalDue = x.due_date_original || x.original_due_date || x.rescheduled_from_due_date || null;
      return {
        id: String(x.id),
        number: num(x.installment_number),
        label: String(x.label || (x.installment_type === "sena" ? "Seña" : `Cuota ${x.installment_number}`)),
        type: x.installment_type === "sena" ? "sena" : "cuota",
        amount,
        paid: instPaid,
        condoned,
        balance: pending,
        due_date: x.due_date ?? null,
        original_due_date: originalDue && originalDue !== x.due_date ? originalDue : null,
        status: st,
        overdue: !cancelled && pending > 0 && !!x.due_date && String(x.due_date) < i.today,
      };
    });

  const credit = new Set(i.creditPaymentIds);
  const payments = i.payments
    .filter((p) => !p.anulado_at)
    .map((p) => ({
      amount: num(p.obligation_amount_contract ?? p.equivalent_amount_event_currency ?? p.amount),
      currency: String(p.event_currency || p.currency || currency).toUpperCase(),
      method: credit.has(String(p.id)) ? "credito" : String(p.payment_method || "otro"),
      status: String(p.status || ""),
      date: (p.payment_date || String(p.created_at || "").slice(0, 10)) || null,
      installment_number: p.installment_number ?? null,
      is_credit: credit.has(String(p.id)),
    }))
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

  const sumBy = (f: (p: (typeof payments)[number]) => boolean) => r2(payments.filter(f).reduce((s, p) => s + p.amount, 0));
  const pendingReview = sumBy((p) => p.status === "informado");
  const creditApplied = sumBy((p) => p.status === "validado" && p.is_credit);
  const planBalance = r2(installments.reduce((s, x) => s + x.balance, 0));

  let blocker: PayBlocker | null = null;
  if (cancelled) blocker = "cancelled";
  else if (balance <= 0) blocker = "no_balance";
  else if (r.terminos_pendientes) blocker = "terms_pending";
  else if (pendingReview > 0 || status === "pendiente_verificacion") blocker = "review";
  else if (i.effectiveBalance == null || !Number.isFinite(i.effectiveBalance)) blocker = "unverified";
  else if (i.controlled && i.nativeFlow !== true) blocker = "closed";
  else if (i.transferBlocked === true) blocker = "agreement_pending";
  else if (i.transferBlocked == null) blocker = "unverified";
  else if (currency !== "ARS") blocker = "foreign_currency";

  const nextRow = installments.find((x) => x.balance > 0) ?? null;
  const canPay = blocker === null;
  return {
    reservation_id: r.id,
    currency,
    total,
    paid,
    balance,
    state: { reservation_status: status, payment_status: String(r.payment_status || ""), cancelled, terms_pending: !!r.terminos_pendientes },
    has_plan: installments.length > 0,
    installments,
    plan_balance: planBalance,
    plan_matches_balance: installments.length === 0 || Math.abs(planBalance - balance) < 0.01,
    payments,
    pending_review_total: pendingReview,
    credit_applied_total: creditApplied,
    extras: i.addons.map((a) => ({ nombre: String(a.nombre), cantidad: num(a.cantidad), subtotal: num(a.subtotal) })),
    pay: {
      can_pay: canPay,
      blocker,
      mp: canPay && (i.controlled ? i.mpEnabled === true : true),
      transfer: canPay,
      next: canPay
        ? nextRow
          ? { installment_number: nextRow.number, label: nextRow.label, amount: r2(Math.min(nextRow.balance, balance)) }
          : { installment_number: null, label: "Saldo", amount: balance }
        : null,
    },
  };
}

export type PaymentPlan = ReturnType<typeof buildPaymentPlan>;
