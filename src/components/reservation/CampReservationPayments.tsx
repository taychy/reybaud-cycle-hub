import { useEffect, useRef, useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/currency";
import { buildWhatsAppUrl, EVENTOS_TRANSFER_INFO as bank } from "@/lib/contactInfo";
import type { PaymentPlan } from "../../../supabase/functions/get-event-participant-by-token/payment-plan";
import { rememberTripCheckout, forgetTripCheckout } from "@/lib/tripCheckoutReturn";

type Plan = Omit<PaymentPlan, "payments">;
type Props = { token: string; reservationId: string; title: string; name: string; snapshot: { total: number; paid: number; balance: number; currency: string } };
const date = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const headers = { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY };
const functionsUrl = import.meta.env.VITE_SUPABASE_URL + "/functions/v1/";

// Solo el enlace privado. Una sesión abierta, incluso de administración, no decide qué reserva se lee.
async function readPlan({ token, reservationId }: Props): Promise<Plan> {
  const response = await fetch(functionsUrl + "get-event-participant-by-token", {
    method: "POST", headers, cache: "no-store", referrerPolicy: "no-referrer",
    body: JSON.stringify({ action: "trip_payment_plan", token }),
  });
  if (!response.ok) throw new Error("plan");
  const { ok, plan } = await response.json();
  if (!ok || plan?.reservation_id !== reservationId || !plan?.installments?.length || !plan.pay) throw new Error("plan");
  return plan;
}

function Summary({ items }: { items: [string, string][] }) {
  return <dl className="grid grid-cols-3 gap-1 text-center tabular-nums">
    {items.map(([label, value]) => (
      <div className="min-w-0 rounded-lg bg-muted/50 px-1 py-2" key={label}>
        <dt className="text-[11px] text-muted-foreground">{label}</dt>
        <dd className="text-xs sm:text-sm font-semibold break-words">{value}</dd>
      </div>
    ))}
  </dl>;
}

export default function CampReservationPayments(props: Props) {
  const { token, reservationId, title, name } = props;
  const [plan, setPlan] = useState<Plan | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"mp" | "transfer" | null>(null);
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const greeting = name ? "Hola, soy " + name + ". " : "Hola. ";
  const contact = (message: string, label: string) => (
    <a href={buildWhatsAppUrl(greeting + message + " (" + title + ")")} target="_blank"
      rel="noopener noreferrer" className="block text-sm font-medium underline underline-offset-4">{label}</a>
  );

  useEffect(() => {
    let active = true;
    forgetTripCheckout(reservationId);
    readPlan(props).then(p => { if (active) setPlan(p); })
      .catch(() => { if (active) setFailed(true); });
    // Si el navegador restaura la vista anterior a un checkout, volver a leer los saldos.
    const restore = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener("pageshow", restore);
    return () => { active = false; window.removeEventListener("pageshow", restore); };
  }, [token, reservationId]);

  if (failed) return (
    <div className="rounded-xl border p-4 space-y-3 text-sm" role="alert">
      <Summary items={[["Total", formatPrice(props.snapshot.total, props.snapshot.currency)], ["Abonado", formatPrice(props.snapshot.paid, props.snapshot.currency)], ["Saldo", formatPrice(props.snapshot.balance, props.snapshot.currency)]]} />
      <p>No pudimos verificar tus cuotas. Si ya pagaste, esperá la acreditación antes de volver a pagar.</p>
      <Button variant="outline" onClick={() => window.location.reload()}>Volver a consultar</Button>
      {contact("Necesito consultar las cuotas de mi reserva.", "Consultar por WhatsApp")}
    </div>
  );
  if (!plan) return <p role="status" className="text-sm text-muted-foreground">Consultando tus cuotas…</p>;

  const money = (n: number) => formatPrice(n, plan.currency);
  const { pay, installments, pending_review_total: review } = plan;
  const next = pay.next;
  const blocked = pay.blocker;
  const afterCheckout = new URLSearchParams(window.location.search).has("retorno_mp");
  const extraBalance = Math.round((plan.balance - plan.plan_balance) * 100) / 100;
  const canPay = pay.can_pay && next && next.amount > 0 && !review && !blocked && extraBalance >= 0;

  async function open(action: "mp" | "transfer" | "checkout") {
    if (lock.current || !canPay || !next || !plan) return;
    lock.current = true;
    let navigating = false;
    setBusy(true);
    setNotice("");
    try {
      const fresh = await readPlan(props);
      if (fresh.pay.next?.installment_number !== next.installment_number ||
          fresh.pay.next?.amount !== next.amount || fresh.balance !== plan.balance ||
          fresh.paid !== plan.paid || !fresh.pay.can_pay || fresh.pending_review_total ||
          (action === "transfer" ? !fresh.pay.transfer : !fresh.pay.mp)) {
        setPlan(fresh);
        setMode(null);
        setNotice("Tu reserva cambió. Revisá el saldo actualizado antes de continuar.");
        return;
      }
      if (action !== "checkout") { setMode(action); return; }
      // La preferencia solo se crea al confirmar. El servidor recalcula el importe y valida el vínculo.
      const response = await fetch(functionsUrl + "create-event-mp-preference", {
        method: "POST", headers, referrerPolicy: "no-referrer",
        body: JSON.stringify({ reservation_id: reservationId, access_token: token, installment_number: next.installment_number }),
      });
      const result = await response.json();
      if (!response.ok || !result.init_point) throw new Error("checkout");
      const url = new URL(result.init_point);
      if (url.protocol !== "https:" || !/(^|\.)mercadopago\.com(\.ar)?$/.test(url.hostname)) throw new Error("checkout");
      rememberTripCheckout(reservationId, token);
      navigating = true;
      window.location.assign(url.href);
      return;
    } catch {
      setMode(null);
      navigating = false;
      setNotice("No pudimos confirmar el acceso al pago. Actualizá la reserva y revisá tus movimientos antes de reintentar.");
    } finally {
      if (!navigating) { lock.current = false; setBusy(false); }
    }
  }

  return (
    <section id="pagos" aria-labelledby="camp-payments" className="rounded-xl border border-border p-4 space-y-4 text-sm">
      <h2 id="camp-payments" className="flex gap-2 items-center font-semibold">
        <CreditCard className="h-4 w-4 text-primary" /> Pagos y cuotas
      </h2>
      <Summary items={[["Total", money(plan.total)], ["Abonado", money(plan.paid)], ["Saldo", money(plan.balance)]]} />
      {plan.credit_applied_total > 0 && <p className="text-xs">El importe abonado incluye {money(plan.credit_applied_total)} de crédito aplicado.</p>}
      {afterCheckout && <div className="space-y-2 rounded-lg bg-muted p-3" role="status">
        <p>Acá ves los pagos ya acreditados. Si pagaste por Mercado Pago, la confirmación puede demorar. No repitas el pago.</p>
        <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Actualizar saldo</Button>
      </div>}
      <ol className="divide-y">
        {installments.map(row => (
          <li key={row.id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h3 className="font-medium">{row.label}</h3>
              <span className={row.overdue ? "text-amber-600 dark:text-amber-400 text-xs" : "text-muted-foreground text-xs"}>
                {plan.state.cancelled ? "Cancelada" : row.status === "condonada" ? "Bonificada" :
                  row.balance === 0 ? "Pagada" : row.paid > 0 ? "Parcial" : "Pendiente"}
                {row.overdue && " · Vencida"}
              </span>
            </div>
            {row.due_date && <p className="text-xs text-muted-foreground">Vencimiento {date(row.due_date)}
              {row.original_due_date && " · Original " + date(row.original_due_date)}</p>}
            <Summary items={[["Importe", money(row.amount)], ["Abonado", money(row.paid)], ["Saldo", money(row.balance)]]} />
            {row.condoned > 0 && <p className="text-xs">Bonificación de {money(row.condoned)}</p>}
          </li>
        ))}
      </ol>
      {plan.extras.length > 0 && <div className="text-xs space-y-1">
        <h3 className="font-semibold">Extras incluidos en el total</h3>
        {plan.extras.map((x, i) => <p key={i}>{x.cantidad} × {x.nombre} · {money(x.subtotal)}</p>)}
      </div>}
      {extraBalance > 0 && <p>El saldo incluye {money(extraBalance)} fuera de las cuotas.</p>}
      {notice && <p role="alert">{notice}</p>}
      {blocked === "review" && <div className="space-y-2">
        <p role="status">Pago en revisión{review > 0 ? " por " + money(review) : ""}. Todavía no se descontó del saldo. Esperá la validación antes de volver a pagar.</p>
        {contact("Quisiera verificar el pago que figura en revisión.", "Consultar el pago informado")}
      </div>}
      {blocked === "terms_pending" && <div className="space-y-2">
        <p>Antes de pagar, aceptá las condiciones desde el enlace que te enviamos. Después volvé a abrir tu reserva.</p>
        {contact("Necesito el enlace para aceptar las condiciones de mi reserva.", "Pedir enlace de condiciones")}
      </div>}
      {blocked === "no_balance" && <p>Tu reserva está saldada.</p>}
      {blocked === "cancelled" && <p>Esta reserva ya no admite pagos.</p>}
      {(extraBalance < 0 || (blocked && !["terms_pending", "no_balance", "cancelled", "review"].includes(blocked))) &&
        contact("Quiero consultar el estado de mis cuotas.", "Consultar con el equipo antes de pagar")}
      {canPay && next && <div className="space-y-3 border-t pt-4">
        <p className="font-medium">{next.label} · A pagar {money(next.amount)}</p>
        {!mode && <>
          {pay.mp && <Button disabled={busy} className="w-full" variant="gold" onClick={() => open("mp")}>Pagar con Mercado Pago</Button>}
          {pay.transfer && <Button disabled={busy} className="w-full" variant="outline" onClick={() => open("transfer")}>Pagar por transferencia</Button>}
        </>}
        {busy && <Loader2 aria-label="Verificando pago" className="h-4 w-4 animate-spin" />}
        {mode === "mp" && <div className="space-y-2">
          <p>Vas a continuar en Mercado Pago por {money(next.amount)}. Si ya pagaste, no repitas la operación.</p>
          <Button disabled={busy} className="w-full" variant="gold" onClick={() => open("checkout")}>Continuar a Mercado Pago</Button>
        </div>}
        {mode === "transfer" && <div className="rounded-lg bg-muted/50 p-3 space-y-2 break-words">
          <p>Alias <strong className="select-all">{bank.alias}</strong></p>
          <p>CBU/CVU <span className="select-all">{bank.cbu}</span></p>
          <p>Titular {bank.titular}</p>
          <p>Transferí {money(next.amount)} y adjuntá el comprobante en WhatsApp para que podamos validarlo.</p>
          {contact("Te envío el comprobante de mi reserva para " + next.label.toLowerCase() + ".", "Enviar comprobante por WhatsApp")}
        </div>}
        {mode && <Button disabled={busy} variant="ghost" className="w-full" onClick={() => setMode(null)}>Volver a medios de pago</Button>}
      </div>}
    </section>
  );
}
