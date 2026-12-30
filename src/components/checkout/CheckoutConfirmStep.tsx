import { Button } from "@/components/ui/button";
import { businessToday } from "@/lib/businessTime";
import { ArrowLeft, ArrowRight, Clock, Zap } from "lucide-react";
import CheckoutSummaryCard from "./CheckoutSummaryCard";
import type { DeclaredPaymentMethod } from "./CheckoutMethodStep";

interface CheckoutConfirmStepProps {
  planName: string;
  frecuencia?: string;
  precioBase: number;
  precioFinal: number;
  moneda: string;
  modality: "total" | "cuotas" | null;
  cuotasCantidad?: number | null;
  cuotaValor?: number | null;
  paymentMethod: DeclaredPaymentMethod;
  discountName?: string | null;
  discountValue?: number | null;
  discountType?: string | null;
  /** Mes que se está pagando, ej. "septiembre 2026". */
  periodoLabel?: string | null;
  periodoInicio?: string | null;
  periodoFin?: string | null;
  processing: boolean;
  onConfirm: () => void;
  onBack: () => void;
}

const activationInfo: Record<DeclaredPaymentMethod, { icon: React.ReactNode; text: string; detail: string }> = {
  mercadopago: {
    icon: <Zap className="w-4 h-4 text-primary" />,
    text: "Activación inmediata",
    detail: "Tu plan se activa automáticamente al confirmar el pago.",
  },
  card: {
    icon: <Zap className="w-4 h-4 text-primary" />,
    text: "Activación inmediata",
    detail: "Tu plan se activa automáticamente al confirmar el pago.",
  },
  efectivo: {
    icon: <Clock className="w-4 h-4 text-amber-400" />,
    text: "Pendiente de validación",
    detail: "Lo revisamos después de tu clase y te avisamos cuando quede acreditado.",
  },
  transferencia: {
    icon: <Clock className="w-4 h-4 text-amber-400" />,
    text: "Pendiente de revisión",
    detail: "Lo revisamos y te avisamos por email cuando quede acreditado.",
  },
  mp_externo: {
    icon: <Clock className="w-4 h-4 text-amber-400" />,
    text: "Pendiente de revisión",
    detail: "Lo revisamos y te avisamos por email cuando quede acreditado.",
  },
  otro: {
    icon: <Clock className="w-4 h-4 text-amber-400" />,
    text: "Pendiente de revisión",
    detail: "Lo revisamos y te avisamos por email cuando quede acreditado.",
  },
};

const confirmLabels: Record<DeclaredPaymentMethod, string> = {
  mercadopago: "Ir a Mercado Pago",
  card: "Continuar con tarjeta",
  efectivo: "Confirmar que ya pagué en efectivo",
  transferencia: "Confirmar pago por transferencia",
  mp_externo: "Confirmar pago por MercadoPago",
  otro: "Confirmar pago",
};

/** DD/MM a partir de un YYYY-MM-DD, sin construir Date (evita drift de zona horaria). */
const fmtDay = (iso: string) => {
  const [, m, d] = iso.substring(0, 10).split("-");
  return `${d}/${m}`;
};

const CheckoutConfirmStep = ({
  planName,
  frecuencia,
  precioBase,
  precioFinal,
  moneda,
  modality,
  cuotasCantidad,
  cuotaValor,
  paymentMethod,
  discountName,
  discountValue,
  discountType,
  periodoLabel,
  periodoInicio,
  periodoFin,
  processing,
  onConfirm,
  onBack,
}: CheckoutConfirmStepProps) => {
  const info = periodoLabel && periodoInicio && periodoInicio > businessToday() &&
      (paymentMethod === "mercadopago" || paymentMethod === "card")
    ? { icon: <Clock className="w-4 h-4 text-primary" />, text: "Pago anticipado",
        detail: `El pago corresponde a ${periodoLabel}. Tu plan actual sigue igual.` }
    : activationInfo[paymentMethod];

  return (
    <div className="space-y-5 w-full max-w-md mx-auto animate-fade-in">
      <div className="text-center space-y-2">
        <h2 className="text-xl font-heading font-bold uppercase tracking-wider text-foreground">
          Revisá tu selección
        </h2>
        <p className="text-sm text-muted-foreground">
          Confirmá que todo esté correcto antes de continuar
        </p>
      </div>

      <CheckoutSummaryCard
        planName={planName}
        precioBase={precioBase}
        precioFinal={precioFinal}
        moneda={moneda}
        frecuencia={frecuencia}
        modality={modality}
        cuotasCantidad={cuotasCantidad}
        cuotaValor={cuotaValor}
        paymentMethod={paymentMethod}
        discountName={discountName}
        discountValue={discountValue}
        discountType={discountType}
      />

      {/* Período que se está pagando */}
      {periodoLabel && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-center">
          <p className="text-sm font-medium text-foreground">
            Estás pagando <span className="uppercase font-heading tracking-wide">{periodoLabel}</span>
          </p>
          {periodoInicio && periodoFin && (
            <p className="text-xs text-muted-foreground mt-0.5">
              Del {fmtDay(periodoInicio)} al {fmtDay(periodoFin)}
            </p>
          )}
        </div>
      )}



      {/* Activation info */}
      <div className="rounded-lg border border-border bg-secondary/30 p-4 flex items-start gap-3">
        {info.icon}
        <div>
          <p className="text-sm font-medium text-foreground">{info.text}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{info.detail}</p>
        </div>
      </div>

      <Button
        variant="gold"
        size="lg"
        className="w-full gap-2"
        disabled={processing}
        onClick={onConfirm}
      >
        {processing ? "Procesando..." : confirmLabels[paymentMethod]}
        <ArrowRight className="w-4 h-4" />
      </Button>

      <button
        onClick={onBack}
        className="flex items-center gap-1.5 mx-auto text-xs text-muted-foreground hover:text-primary transition-colors"
      >
        <ArrowLeft className="w-3 h-3" />
        Cambiar medio de pago
      </button>
    </div>
  );
};

export default CheckoutConfirmStep;
