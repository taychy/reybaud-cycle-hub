import type { ReactNode } from "react";
import { useParams } from "react-router-dom";
import { ChevronDown, CreditCard, ExternalLink, Info, MessageCircle } from "lucide-react";
import { buildWhatsAppUrl } from "@/lib/contactInfo";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { deudaExigibleReserva, isReservaSinDeuda } from "@/lib/reservationRefunds";
import type { EventPaymentPolicy } from "@/lib/eventPaymentPolicy";

interface Props {
  policy: EventPaymentPolicy;
  /** Muestra título "Formas de pago" (landing / estado de reserva). */
  titled?: boolean;
}

const PolicyContent = ({ policy, titled }: Props) => (
  <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2" aria-label="Formas de pago">
    {titled && <p className="text-sm font-semibold text-foreground">Formas de pago</p>}
    <div className="flex items-start gap-2">
      <Info className="w-4 h-4 text-primary mt-0.5 shrink-0" />
      <p className="text-xs leading-relaxed text-foreground">
        Precio contractual en {policy.contract_currency}. Pago en {policy.contract_currency} efectivo
        {policy.eur_cash_surcharge_pct > 0 ? ` + ${policy.eur_cash_surcharge_pct}%` : " sin recargo"}. Transferencia en
        ARS: cotización vigente de la app + {policy.ars_transfer_surcharge_pct}%.
      </p>
    </div>
    {policy.external_portal && (
      <div className="space-y-1.5 border-t border-primary/20 pt-2">
        <a
          href={policy.external_portal.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
        >
          {policy.external_portal.label} <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          <span className="sr-only">(se abre en una pestaña nueva)</span>
        </a>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Es un portal externo a Reybaud y se abre en una pestaña nueva. El pago no se acredita automáticamente: después
          de pagar, informá el comprobante desde tu reserva y lo validamos desde administración.
        </p>
      </div>
    )}
  </div>
);

export const RIMINI_ID = "4c37ae21-fa91-415c-aede-4b0b5240b424";

interface TripBalance {
  reservation_status: string;
  payment_status: string;
  balance_due: number | null;
  amount_total: number | null;
  amount_paid: number;
}

const activeTrip = (r: TripBalance) =>
  !isReservaSinDeuda(r.reservation_status) &&
  !["cancelacion_solicitada", "expirada", "vencida", "anulada"].includes(r.reservation_status);

export const hasRiminiBalance = (r: TripBalance) =>
  activeTrip(r) && !["pago_validado", "pagado", "no_aplica"].includes(r.payment_status) && deudaExigibleReserva(r) > 0;

// En la landing y los dos formularios de alta aún no hay saldo exigible.
// Los selectores de medio de pago y las condiciones del viaje siguen en sus pasos.
export default function EventPaymentPolicyNotice(props: Props) {
  const { id } = useParams();
  return id === RIMINI_ID ? null : <PolicyContent {...props} />;
}

export function RiminiPaymentDetails({ policy, children }: { policy?: EventPaymentPolicy; children?: ReactNode }) {
  return (
    <details className="group rounded-xl border border-primary/40 bg-primary/5">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
        <CreditCard aria-hidden="true" className="h-4 w-4 text-primary" />
        Cómo pagar
        <ChevronDown aria-hidden="true" className="ml-auto h-4 w-4 text-primary group-open:rotate-180" />
      </summary>
      <div className="space-y-3 px-3 pb-3">
        <div className="space-y-1 px-1 text-sm">
          <p className="font-semibold">Seña de €500 por persona</p>
          <p className="text-muted-foreground">
            Se abona con el enlace de Oxygen Hotel. Si te falta el enlace o pagaste una parte, consultá con la escuela
            antes de pagar. Si ya abonaste la seña, no la repitas.
          </p>
        </div>
        <p className="px-1 text-sm font-semibold">Saldo después de la seña</p>
        {/* El portal anterior exige una sesión privada. No usarlo como enlace común. */}
        {policy && <PolicyContent policy={{ ...policy, external_portal: null }} />}
        {children}
      </div>
    </details>
  );
}

// La baja de este viaje se solicita por escrito. No envía mensajes ni cambia la reserva.
export function RiminiWithdrawal({ reservation }: { reservation: TripBalance }) {
  const { isImpersonating } = useImpersonation();
  if (!activeTrip(reservation) || isImpersonating) return null;
  return (
    <details className="group rounded-xl border border-border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
        Solicitar baja del viaje
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180" />
      </summary>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-sm text-muted-foreground">
          Para pedir la baja de Rímini 2027, completá el mensaje con tu nombre y apellido y envialo por WhatsApp.
          Administración revisará tu solicitud según las condiciones del viaje. Abrir el chat no cancela la reserva.
        </p>
        <a
          href={buildWhatsAppUrl(
            "Hola, soy [nombre y apellido]. Solicito la baja de mi reserva para Rímini del 10 al 18 de junio de 2027. Por favor, confirmen la recepción y los pasos a seguir.",
          )}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/60 px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10"
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
          Preparar mensaje en WhatsApp
        </a>
      </div>
    </details>
  );
}
