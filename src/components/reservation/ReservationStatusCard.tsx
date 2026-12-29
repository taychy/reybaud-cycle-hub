import { useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from "react";
import { deudaExigibleReserva, isReservaSinDeuda } from "@/lib/reservationRefunds";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { formatPrice } from "@/lib/currency";
import {
  Shield,
  CheckCircle,
  AlertCircle,
  Clock,
  XCircle,
  Ban,
  Banknote,
  FileText,
  MessageCircle,
  CreditCard,
  Eye,
  Upload,
  X,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Bell,
  CalendarDays,
  ArrowRight,
  HelpCircle,
  Bike,
  Footprints,
  Plane,
  ShieldCheck,
  Package,
  CircleDot,
  Loader2,
  Landmark,
  BedDouble,
  Users,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

/** Session proof for Mercado Pago charges: controlled trips only start a charge for the reservation's owner. */
const mpAuthHeader = async (): Promise<Record<string, string>> => {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ? { Authorization: `Bearer ${data.session.access_token}` } : {};
};
import ReportPaymentDrawer from "./ReportPaymentDrawer";
import PayByTransferDrawer from "./PayByTransferDrawer";
import { parsePaymentPolicy } from "@/lib/eventPaymentPolicy";
import EventPaymentPolicyNotice, {
  RIMINI_ID,
  hasRiminiBalance,
  RiminiPaymentDetails,
  RiminiWithdrawal,
} from "@/components/event/EventPaymentPolicyNotice";
import CancelReservationDrawer from "./CancelReservationDrawer";
import TripBikeDrawer from "./TripBikeDrawer";
import TripPedalsDrawer from "./TripPedalsDrawer";
import TripTransportDrawer from "./TripTransportDrawer";
import TripDocumentDrawer from "./TripDocumentDrawer";
import TripExtrasDrawer from "./TripExtrasDrawer";
import TripFoodSurveyDrawer from "./TripFoodSurveyDrawer";
import TripAdditionalDayQuestion from "./TripAdditionalDayQuestion";
import ExtraMealsSurveyCard from "./ExtraMealsSurveyCard";
import { isFoodSurveyEnabled } from "@/lib/foodSurvey";
import TripChoiceSurveyDrawer from "./TripChoiceSurveyDrawer";
import { getChoiceSurveys, choiceSurveyStepKey, type ChoiceSurveyConfig } from "@/lib/choiceSurvey";
import { Shirt } from "lucide-react";
import { buildWhatsAppUrl, buildRecordHoraHelpMessage } from "@/lib/contactInfo";
import StudentInstallmentsPlan, { StudentInstallmentsPlanHandle } from "./StudentInstallmentsPlan";
import { StudentTermsPendingBanner } from "./ReservationTermsPending";
import ReschedulingEntry from "@/components/rescheduling/ReschedulingEntry";
import StudentTripAssistedReceipt from "./StudentTripAssistedReceipt";
import TripCampPrep from "./TripCampPrep";
import { useTripNativeFlow, useTripMpEnabled } from "@/hooks/useTripNativeFlow";

interface Reservation {
  id: string;
  created_by?: string | null;
  reservation_status: string;
  payment_status: string;
  amount_total: number | null;
  amount_paid: number;
  balance_due: number | null;
  price_snapshot: number | null;
  currency_snapshot: string | null;
  moneda: string;
  metodo_pago: string;
  notas: string | null;
  admin_notes: string | null;
  participant_notes: string | null;
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
  next_due_date: string | null;
}

interface CancellationPolicy {
  allow_cancellation: boolean;
  cancellation_days_before: number;
  cancellation_type: string;
  cancellation_text_short: string;
  cancellation_text_full: string;
  require_reason: boolean;
}

interface ReservationStatusCardProps {
  reservation: Reservation;
  alumnoId: string;
  eventCurrency: string;
  eventId: string;
  eventDate: string;
  eventTitle: string;
  eventType?: string;
  eventMetadata?: any;
  reglamentoUrl?: string;
  whatsappUrl?: string;
  alumnoNombre?: string | null;
  hideHelpAndCancel?: boolean;
  onPaymentReported: () => void;
  /** Contenido opcional que la pantalla padre quiere mostrar justo debajo de "Tu paquete". */
  afterPackageSlot?: ReactNode;
}

interface TimelineEntry {
  date: string;
  label: string;
  type: "reservation" | "payment" | "notification" | "status";
  detail?: string;
}

interface NotificationRecord {
  id: string;
  tipo: string;
  canal: string;
  asunto: string;
  created_at: string;
}

interface PaymentRecord {
  id: string;
  amount: number;
  currency: string;
  payment_date: string;
  status: string;
  created_at: string;
}

const installmentFromMetadata = (meta: any) => {
  if (!meta?.installments_enabled || !meta?.installments) return [];
  return meta.installments as { number: number; amount: string; due_date: string; label: string }[];
};

/* ─── Human-friendly status messages ─── */
const getHumanStatus = (
  reservation: Reservation,
  isTripLike: boolean = true,
): { title: string; subtitle: string; tone: "success" | "info" | "warning" | "error" | "neutral" } => {
  const rs = reservation.reservation_status;
  const ps = reservation.payment_status;

  // Non-trip events (record_hora, carrera, otro): simple school-event experience
  if (!isTripLike) {
    if (["cancelada", "rechazada"].includes(rs))
      return { title: "Inscripción cancelada", subtitle: "", tone: "neutral" };
    if (rs === "reserva_confirmada" && ps === "pago_validado")
      return {
        title: "Inscripción y pago confirmados 🎉",
        subtitle: "Te esperamos el día del evento.",
        tone: "success",
      };
    if (rs === "reserva_confirmada" && ps === "pago_informado")
      return {
        title: "Pago informado, en revisión",
        subtitle: "Estamos verificando tu pago. Te avisamos cuando esté confirmado.",
        tone: "info",
      };
    if (rs === "reserva_confirmada" && ps === "no_aplica")
      return { title: "Inscripción confirmada 🎉", subtitle: "Te esperamos el día del evento.", tone: "success" };
    if (rs === "reserva_confirmada")
      return {
        title: "Inscripción confirmada",
        subtitle: "Realizá tu pago e informalo para asegurar tu lugar.",
        tone: "warning",
      };
    if (ps === "pago_informado")
      return {
        title: "Pago informado, en revisión",
        subtitle: "Estamos verificando tu pago. Te avisamos cuando esté confirmado.",
        tone: "info",
      };
    return {
      title: "Inscripción recibida",
      subtitle: "El equipo está revisando tu inscripción. Te avisamos pronto.",
      tone: "info",
    };
  }

  if (rs === "reserva_confirmada" && ps === "pago_validado")
    return {
      title: "¡Tu lugar está confirmado! 🎉",
      subtitle: "Todo en orden. Ahora a preparar el viaje.",
      tone: "success",
    };
  if (rs === "reserva_confirmada" && ps === "parcial")
    return {
      title: "Tu lugar ya está reservado",
      subtitle: "Registramos correctamente tu pago inicial. Seguí completando tu plan de pago.",
      tone: "info",
    };
  if (rs === "reserva_confirmada" && ps === "pago_informado")
    return {
      title: "Tu lugar ya está reservado",
      subtitle: "Estamos verificando tu último pago. No necesitás hacer nada más por ahora.",
      tone: "info",
    };
  if (rs === "reserva_confirmada" && ps === "no_informado")
    return {
      title: "Tu lugar ya está reservado",
      subtitle: "Realizá tu pago para asegurar tu lugar.",
      tone: "warning",
    };
  if (rs === "solicitud_enviada")
    return {
      title: "Solicitud recibida",
      subtitle: "El equipo está revisando tu solicitud. Te avisamos pronto.",
      tone: "info",
    };
  if (rs === "reserva_pendiente")
    return { title: "Reserva pendiente", subtitle: "Estamos procesando tu reserva.", tone: "info" };
  if (ps === "pago_rechazado")
    return {
      title: "Revisá tu pago",
      subtitle: "Hubo un problema con tu comprobante. Actualizalo para continuar.",
      tone: "error",
    };
  if (rs === "cancelacion_solicitada")
    return {
      title: "Cancelación en proceso",
      subtitle: "Tu solicitud de cancelación está siendo revisada.",
      tone: "neutral",
    };
  if (rs === "cancelada") return { title: "Reserva cancelada", subtitle: "Tu reserva fue cancelada.", tone: "neutral" };
  if (rs === "rechazada")
    return { title: "Reserva rechazada", subtitle: "Contactá al equipo para más información.", tone: "error" };
  if (ps === "pago_informado")
    return {
      title: "Pago en revisión",
      subtitle: "Estamos verificando tu pago. Te avisamos cuando esté confirmado.",
      tone: "info",
    };
  return { title: "Tu reserva está activa", subtitle: "", tone: "info" };
};

const toneStyles: Record<string, { border: string; bg: string; icon: string; iconBg: string }> = {
  success: {
    border: "border-emerald-500/40",
    bg: "bg-emerald-500/5",
    icon: "text-emerald-400",
    iconBg: "bg-emerald-500/20",
  },
  info: { border: "border-primary/30", bg: "bg-primary/5", icon: "text-primary", iconBg: "bg-primary/20" },
  warning: { border: "border-amber-500/40", bg: "bg-amber-500/5", icon: "text-amber-400", iconBg: "bg-amber-500/20" },
  error: {
    border: "border-destructive/40",
    bg: "bg-destructive/5",
    icon: "text-destructive",
    iconBg: "bg-destructive/20",
  },
  neutral: { border: "border-border", bg: "bg-muted/30", icon: "text-muted-foreground", iconBg: "bg-muted" },
};

const toneIcon: Record<string, typeof CheckCircle> = {
  success: CheckCircle,
  info: Shield,
  warning: AlertCircle,
  error: XCircle,
  neutral: Ban,
};

/* ─── Onboarding stepper ─── */
const stepperSteps = [
  { key: "reserva", label: "Reserva realizada", description: "Tu lugar fue separado" },
  { key: "pago", label: "Pago cargado", description: "Informaste tu comprobante" },
  { key: "validacion", label: "Pago validado", description: "Confirmado por administración" },
];

const getStepperIndex = (reservation: Reservation): number => {
  if (reservation.reservation_status === "reserva_confirmada" && reservation.payment_status === "pago_validado")
    return 3;
  if (["pago_informado", "pago_validado"].includes(reservation.payment_status)) return 2;
  if (reservation.payment_status === "parcial") return 2;
  return 1;
};

const getStepperLabel = (index: number): string => {
  if (index >= 3) return "¡Todo listo!";
  if (index === 2) return "Estás acá: verificación en curso";
  return "Estás acá: completando tu plan de pago";
};

/* ─── Checklist items ─── */
interface ChecklistItem {
  id: string;
  label: string;
  description: string;
  icon: typeof Bike;
  completed: boolean;
  actionType: "bike" | "pedals" | "document" | "payment" | "extras" | "food" | "choice" | "none";
}

const buildChecklist = (reservation: Reservation, meta: any, checklistData: Record<string, any>): ChecklistItem[] => {
  const items: ChecklistItem[] = [
    {
      id: "reserva",
      label: "Reserva realizada",
      description: "Tu lugar está separado",
      icon: CheckCircle,
      completed: true,
      actionType: "none",
    },
    {
      id: "extras",
      label: "Configurar mi viaje",
      description: "Habitación, comidas, bici y extras",
      icon: Package,
      completed: !!checklistData["extras"]?.completed,
      actionType: "extras",
    },
    {
      id: "pago",
      label: "Informar próximo pago",
      description: "Cargá tu comprobante de pago",
      icon: Banknote,
      completed:
        reservation.payment_status === "pago_validado" ||
        (reservation.amount_total != null && reservation.amount_paid >= reservation.amount_total),
      actionType: "payment",
    },
    {
      id: "bici",
      label: "Bicicleta y posición",
      description: "Cargá tu estatura, talle o fitting",
      icon: Bike,
      completed: !!checklistData["bici"]?.completed,
      actionType: "bike",
    },
    {
      id: "pedales",
      label: "Pedales y calas",
      description: "Contanos qué usás o subí una foto",
      icon: Footprints,
      completed: !!checklistData["pedales"]?.completed,
      actionType: "pedals",
    },
    {
      id: "pasaje",
      label: "Pasaje o transporte",
      description: "Reserva de vuelo o info de llegada",
      icon: Plane,
      completed: !!checklistData["pasaje"]?.completed,
      actionType: "document",
    },
    {
      id: "seguro",
      label: "Seguro viajero",
      description: "Adjuntá tu póliza de seguro",
      icon: ShieldCheck,
      completed: !!checklistData["seguro"]?.completed,
      actionType: "document",
    },
  ];

  const enabledSteps = meta?.checklist_steps;
  const base =
    enabledSteps && Array.isArray(enabledSteps) ? items.filter((item) => enabledSteps.includes(item.id)) : items;

  // Encuesta gastronómica: solo en viajes que la habilitan por metadata.
  if (isFoodSurveyEnabled(meta)) {
    base.push({
      id: "gastronomia",
      label: "Encuesta gastronómica",
      description: "Alimentación, alergias y almuerzos/cenas disponibles",
      icon: Package,
      completed: !!checklistData["gastronomia"]?.completed,
      actionType: "food",
    });
  }
  for (const sv of getChoiceSurveys(meta)) {
    const sk = choiceSurveyStepKey(sv.key);
    const ans = checklistData[sk]?.data?.respuesta;
    const opt = sv.options.find((o) => o.value === ans);
    base.push({
      id: sk,
      label: sv.title,
      description: opt ? `Tu respuesta: ${opt.label} · tocá para cambiarla` : sv.question,
      icon: Shirt,
      completed: !!checklistData[sk]?.completed,
      actionType: "choice",
    });
  }
  return base;
};

const StandardReservationStatusCard = ({
  reservation: rawReservation,
  alumnoId,
  eventCurrency,
  eventId,
  eventDate,
  eventTitle,
  eventType,
  eventMetadata,
  reglamentoUrl,
  whatsappUrl,
  alumnoNombre,
  hideHelpAndCancel,
  onPaymentReported,
  afterPackageSlot,
}: ReservationStatusCardProps) => {
  // Saldo efectivo (pagos reales a Reybaud + pagos directos confirmados en transferencias de cupo).
  // El aviso de Rímini espera las lecturas ya existentes, sin cambiar las acciones de pago.
  const balanceKey = [rawReservation.id, rawReservation.amount_paid, rawReservation.balance_due].join("/");
  const [checkedBalance, setCheckedBalance] = useState("");
  const [checkedTransfer, setCheckedTransfer] = useState("");
  const [checkedTerms, setCheckedTerms] = useState("");
  const [effBalance, setEffBalance] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    supabase
      .rpc("reservation_effective_payment_summary" as any, { p_reservation_id: rawReservation.id })
      .then(({ data, error }) => {
        if (!current) return;
        if (eventId === RIMINI_ID) setCheckedBalance(error ? "" : balanceKey);
        const d = data as any;
        setEffBalance(d && Number(d.direct_external_confirmed) > 0 ? Number(d.effective_balance) : null);
      });
    return () => {
      current = false;
    };
  }, [rawReservation.id, rawReservation.amount_paid, rawReservation.balance_due, eventId, balanceKey]);
  const reservation = useMemo(() => {
    // Canceladas/rechazadas: deuda exigible 0 (el importe original no cobrado no se exige).
    if (isReservaSinDeuda(rawReservation.reservation_status)) return { ...rawReservation, balance_due: 0 };
    return effBalance == null
      ? rawReservation
      : {
          ...rawReservation,
          balance_due: Math.min(Number(rawReservation.balance_due ?? rawReservation.amount_total ?? 0), effBalance),
        };
  }, [rawReservation, effBalance]);
  // Trip-like events show full onboarding (checklist + stepper + payment plan).
  // School events (record_hora, carrera, otro) show only the confirmation banner.
  const isTripLike = eventType === "camp" || eventType === "viaje";
  const { toast } = useToast();
  const [showPaymentDrawer, setShowPaymentDrawer] = useState(false);
  const [preselectedInstallmentId, setPreselectedInstallmentId] = useState<string | null>(null);
  const [paymentMode, setPaymentMode] = useState<"paid" | "cash" | undefined>(undefined);
  const [paymentMethodInit, setPaymentMethodInit] = useState<string | undefined>(undefined);
  const [paymentCurrencyInit, setPaymentCurrencyInit] = useState<string | undefined>(undefined);
  const [paymentAmountInit, setPaymentAmountInit] = useState<number | undefined>(undefined);
  const paymentPolicy = useMemo(() => parsePaymentPolicy(eventMetadata), [eventMetadata]);
  const [showTransferDrawer, setShowTransferDrawer] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [mpLoading, setMpLoading] = useState(false);
  const [transferBlocked, setTransferBlocked] = useState(false);
  const [termsPending, setTermsPending] = useState(false);
  const [termsTick, setTermsTick] = useState(0);
  const transferKey = [reservation.id, reservation.amount_paid, termsPending].join("/");
  const termsKey = [reservation.id, termsTick].join("/");
  useEffect(() => {
    let current = true;
    supabase
      .rpc("reservation_transfer_payment_blocked" as any, { p_reservation_id: reservation.id })
      .then(({ data, error }) => {
        if (!current) return;
        if (eventId === RIMINI_ID) setCheckedTransfer(error ? "" : transferKey);
        setTransferBlocked(data === true || termsPending);
      });
    return () => {
      current = false;
    };
  }, [reservation.id, reservation.amount_paid, termsPending, eventId, transferKey]);
  useEffect(() => {
    let current = true;
    supabase
      .from("event_reservations" as any)
      .select("terminos_pendientes")
      .eq("id", reservation.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!current) return;
        if (eventId === RIMINI_ID) setCheckedTerms(error || !data ? "" : termsKey);
        setTermsPending((data as any)?.terminos_pendientes === true);
      });
    return () => {
      current = false;
    };
  }, [reservation.id, termsTick, eventId, termsKey]);
  const showRiminiPayment =
    eventId === RIMINI_ID &&
    checkedBalance === balanceKey &&
    checkedTransfer === transferKey &&
    checkedTerms === termsKey &&
    !termsPending &&
    !transferBlocked &&
    hasRiminiBalance(reservation);
  const [showCancelDrawer, setShowCancelDrawer] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showBikeDrawer, setShowBikeDrawer] = useState(false);
  const [showPedalsDrawer, setShowPedalsDrawer] = useState(false);
  const [showTransportDrawer, setShowTransportDrawer] = useState(false);
  const [showExtrasDrawer, setShowExtrasDrawer] = useState(false);
  const [docDrawer, setDocDrawer] = useState<{
    open: boolean;
    stepKey: string;
    title: string;
    description: string;
    helpText: string;
    icon: React.ReactNode;
  }>({
    open: false,
    stepKey: "",
    title: "",
    description: "",
    helpText: "",
    icon: null,
  });
  const [checklistData, setChecklistData] = useState<Record<string, any>>({});
  const [showFoodDrawer, setShowFoodDrawer] = useState(false);
  const [choiceSurvey, setChoiceSurvey] = useState<ChoiceSurveyConfig | null>(null);
  const openChoice = (id: string) =>
    setChoiceSurvey(getChoiceSurveys(eventMetadata).find((x) => choiceSurveyStepKey(x.key) === id) ?? null);
  const [lodging, setLodging] = useState<{
    package_nombre: string | null;
    room_nombre: string | null;
    room_tipo: string | null;
    room_genero: string | null;
    room_capacidad: number | null;
    roommates: string[] | null;
  } | null>(null);
  const [pendingPayments, setPendingPayments] = useState<
    Array<{
      id: string;
      original_amount: number;
      original_currency: string;
      review_notes: string | null;
      status: string;
    }>
  >([]);
  const [nextInst, setNextInst] = useState<{
    installment_number: number;
    amount: number;
    balance_due: number;
    due_date: string | null;
    label: string | null;
  } | null>(null);
  const [mpChoice, setMpChoice] = useState<"cuota" | "total">("cuota");
  const planRef = useRef<StudentInstallmentsPlanHandle | null>(null);

  // Auto-disparar acción cuando viene del email con ?action=pay|cash (y ?reserva=:id matching).
  // - action=pay  → checkout de Mercado Pago directo (NO el drawer "Ya pagué")
  // - action=cash → abrir drawer en modo "Pagaré efectivo"
  const [pendingMpFromEmail, setPendingMpFromEmail] = useState(false);
  useEffect(() => {
    const action = searchParams.get("action");
    const reservaParam = searchParams.get("reserva");
    if (!action) return;
    if (reservaParam && reservaParam !== reservation.id) return;
    if (action === "pay") {
      // Diferimos hasta que pendingForMP esté calculado (otro effect lo dispara).
      setPendingMpFromEmail(true);
    } else if (action === "cash") {
      setPaymentMode("cash");
      setShowPaymentDrawer(true);
    }
    // limpiar params para que no re-dispare
    const next = new URLSearchParams(searchParams);
    next.delete("action");
    next.delete("reserva");
    setSearchParams(next, { replace: true });
  }, [searchParams, reservation.id, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.rpc("get_my_reservation_lodging" as any, { _reservation_id: reservation.id });
      if (cancelled) return;
      const row: any = Array.isArray(data) ? data[0] : data;
      setLodging(row ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [reservation.id]);

  const loadChecklistData = useCallback(async () => {
    const { data } = await supabase.from("reservation_checklist_data").select("*").eq("reservation_id", reservation.id);
    if (data) {
      const map: Record<string, any> = {};
      data.forEach((row) => {
        map[row.step_key] = row;
      });
      setChecklistData(map);
    }
  }, [reservation.id]);

  // Pagos del alumno: pendientes (informado) y rechazados recientes,
  // para mostrar el aviso "no reconocido todavía".
  const loadPendingPayments = useCallback(async () => {
    const { data } = await supabase
      .from("reservation_payments" as any)
      .select("id, original_amount, original_currency, amount, currency, review_notes, status")
      .eq("reservation_id", reservation.id)
      .in("status", ["informado", "rechazado"])
      .order("created_at", { ascending: false });
    if (data) {
      setPendingPayments(
        (data as any[]).map((p) => ({
          id: p.id,
          original_amount: p.original_amount ?? p.amount,
          original_currency: p.original_currency ?? p.currency,
          review_notes: p.review_notes,
          status: p.status,
        })),
      );
    }
  }, [reservation.id]);

  // Cargar próxima cuota pendiente (de reservation_installments) para ofrecer "Pagar 1ª cuota / seña"
  const loadNextInstallment = useCallback(async () => {
    const { data } = await supabase
      .from("reservation_installments" as any)
      .select("installment_number, amount, balance_due, due_date, label, status")
      .eq("reservation_id", reservation.id)
      .not("status", "in", "(pagada,condonada)")
      .order("installment_number", { ascending: true })
      .limit(1);
    const row = (data as any[])?.[0];
    if (row) {
      const pending = Number(row.balance_due ?? row.amount ?? 0);
      setNextInst({
        installment_number: row.installment_number,
        amount: Number(row.amount ?? 0),
        balance_due: pending,
        due_date: row.due_date,
        label: row.label,
      });
    } else {
      setNextInst(null);
    }
  }, [reservation.id]);

  useEffect(() => {
    loadChecklistData();
    loadPendingPayments();
    loadNextInstallment();
  }, [loadChecklistData, loadPendingPayments, loadNextInstallment, reservation.updated_at]);

  const installments = installmentFromMetadata(eventMetadata);
  const currency = reservation.currency_snapshot || reservation.moneda || eventCurrency;
  const humanStatus = getHumanStatus(reservation, isTripLike);
  const tone = toneStyles[humanStatus.tone];
  const StatusIcon = toneIcon[humanStatus.tone];

  const isPaymentValidated = reservation.payment_status === "pago_validado";
  const isConfirmed = reservation.reservation_status === "reserva_confirmada";
  const hasInformedPayment = ["pago_informado", "parcial"].includes(reservation.payment_status);
  const isPayable =
    !isPaymentValidated &&
    reservation.payment_status !== "no_aplica" &&
    !["cancelada", "rechazada", "cancelacion_solicitada"].includes(reservation.reservation_status);
  const isFullyDone = isConfirmed && isPaymentValidated;

  // Cancellation policy
  const cancellationPolicy: CancellationPolicy = {
    allow_cancellation: eventMetadata?.allow_cancellation ?? false,
    cancellation_days_before: eventMetadata?.cancellation_days_before ?? 7,
    cancellation_type: eventMetadata?.cancellation_type ?? "sin_penalidad",
    cancellation_text_short: eventMetadata?.cancellation_text_short ?? "",
    cancellation_text_full: eventMetadata?.cancellation_text_full ?? "",
    require_reason: eventMetadata?.require_cancellation_reason ?? false,
  };

  const daysUntilEvent = eventDate
    ? Math.ceil((new Date(eventDate + "T00:00:00").getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : 999;
  const withinCancellationWindow = daysUntilEvent >= cancellationPolicy.cancellation_days_before;
  const canCancel =
    cancellationPolicy.allow_cancellation &&
    withinCancellationWindow &&
    !["cancelada", "rechazada", "cancelacion_solicitada"].includes(reservation.reservation_status);

  const stepperIndex = getStepperIndex(reservation);

  /* ─── Installment helpers ─── */
  const paidInstallments = installments.filter((_inst, idx) => {
    const accBefore = installments.slice(0, idx).reduce((s, c) => s + (parseFloat(c.amount) || 0), 0);
    return (reservation.amount_paid || 0) >= accBefore + (parseFloat(_inst.amount) || 0);
  }).length;
  const pendingInstallments = installments.length - paidInstallments;
  const nextInstallment = installments[paidInstallments] || null;

  /* ─── Financial percentage ─── */
  const total = reservation.amount_total || 0;
  const paid = reservation.amount_paid || 0;
  const paidPercent = total > 0 ? Math.min(Math.round((paid / total) * 100), 100) : 0;

  /* ─── Next due date ─── */
  const nextDueDate = nextInstallment?.due_date
    ? new Date(nextInstallment.due_date + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })
    : reservation.next_due_date
      ? new Date(reservation.next_due_date + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })
      : null;

  /* ─── Next step message ─── */
  // Dispara la acción del primer paso de preparación pendiente.
  const openFirstPrepDrawer = () => {
    const list = buildChecklist(reservation, eventMetadata, checklistData);
    const extras = list.find((c) => c.id === "extras");
    if (extras && !extras.completed) {
      setShowExtrasDrawer(true);
      return;
    }
    const order = ["bici", "pedales", "pasaje", "seguro"];
    for (const id of order) {
      const item = list.find((c) => c.id === id);
      if (item && !item.completed) {
        if (item.actionType === "bike") {
          setShowBikeDrawer(true);
          return;
        }
        if (item.actionType === "pedals") {
          setShowPedalsDrawer(true);
          return;
        }
        if (id === "pasaje") {
          setShowTransportDrawer(true);
          return;
        }
        if (item.actionType === "document") {
          setDocDrawer({
            open: true,
            stepKey: id,
            title: item.label,
            description: item.description,
            helpText: "",
            icon: <ShieldCheck className="w-5 h-5 text-primary" />,
          });
          return;
        }
      }
    }
  };

  const buildNextPrepStep = (): { text: string; urgent: boolean; action?: () => void } | null => {
    const checklistForPrep = buildChecklist(reservation, eventMetadata, checklistData);
    const nextPrep = checklistForPrep.find((c) => !c.completed && c.id !== "reserva" && c.id !== "pago");
    if (!nextPrep) return null;
    const action =
      nextPrep.id === "extras"
        ? openFirstPrepDrawer
        : nextPrep.actionType === "choice"
          ? () => openChoice(nextPrep.id)
          : nextPrep.actionType === "food"
            ? () => setShowFoodDrawer(true)
            : nextPrep.actionType === "bike"
              ? () => setShowBikeDrawer(true)
              : nextPrep.actionType === "pedals"
                ? () => setShowPedalsDrawer(true)
                : nextPrep.id === "pasaje"
                  ? () => setShowTransportDrawer(true)
                  : nextPrep.actionType === "document"
                    ? () =>
                        setDocDrawer({
                          open: true,
                          stepKey: nextPrep.id,
                          title: nextPrep.label,
                          description: nextPrep.description,
                          helpText: "",
                          icon: <ShieldCheck className="w-5 h-5 text-primary" />,
                        })
                    : undefined;
    return {
      text: `Próximo paso: ${nextPrep.label.toLowerCase()}. ${nextPrep.description}.`,
      urgent: false,
      action,
    };
  };

  // Días hasta el próximo vencimiento de cuota (si lo hay)
  const daysUntilNextDue: number | null = (() => {
    const due = nextInst?.due_date ?? reservation.next_due_date ?? null;
    if (!due) return null;
    const diff = Math.ceil((new Date(due + "T23:59:59").getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    return diff;
  })();
  const PAYMENT_REMINDER_DAYS = 7;
  const paymentDueSoon = daysUntilNextDue !== null && daysUntilNextDue <= PAYMENT_REMINDER_DAYS;

  const scrollToPlan = () => planRef.current?.scrollAndExpand();

  const getNextStep = (): { text: string; urgent: boolean; action?: () => void } | null => {
    if (isFullyDone) return null;
    if (reservation.reservation_status === "solicitud_enviada")
      return { text: "El equipo está revisando tu solicitud. Te avisamos pronto.", urgent: false };
    if (reservation.payment_status === "pago_informado")
      return { text: "Estamos verificando tu pago. No necesitás hacer nada más por ahora.", urgent: false };
    // Sin seña pagada → priorizar el pago de la seña
    if (reservation.payment_status === "no_informado" && total > 0)
      return {
        text: "Pagá tu seña para empezar a preparar tu viaje.",
        urgent: true,
        action: scrollToPlan,
      };
    if (reservation.payment_status === "pago_rechazado")
      return {
        text: "Tu pago fue rechazado. Revisá los datos e intentá nuevamente.",
        urgent: true,
        action: scrollToPlan,
      };
    // Seña pagada / parcial → preparación primero; cuota solo si está cerca del vencimiento
    if (reservation.payment_status === "parcial") {
      if (paymentDueSoon && nextInstallment) {
        const dueDate = nextInstallment.due_date
          ? new Date(nextInstallment.due_date + "T12:00:00").toLocaleDateString("es-AR", {
              day: "numeric",
              month: "short",
            })
          : null;
        return {
          text: `Próximo paso: pagar tu siguiente cuota de ${formatPrice(parseFloat(nextInstallment.amount), currency)}${dueDate ? ` antes del ${dueDate}` : ""}.`,
          urgent: true,
          action: scrollToPlan,
        };
      }
      const prep = buildNextPrepStep();
      if (prep) return prep;
      if (nextInstallment) {
        const dueDate = nextInstallment.due_date
          ? new Date(nextInstallment.due_date + "T12:00:00").toLocaleDateString("es-AR", {
              day: "numeric",
              month: "short",
            })
          : null;
        return {
          text: `Tu próxima cuota vence${dueDate ? ` el ${dueDate}` : " próximamente"}. Te avisaremos cuando se acerque la fecha.`,
          urgent: false,
          action: scrollToPlan,
        };
      }
      return null;
    }
    if (reservation.reservation_status === "cancelacion_solicitada")
      return { text: "Tu solicitud de cancelación está siendo revisada.", urgent: false };
    return null;
  };
  const nextStep = getNextStep();

  /* ─── Checklist ─── */
  const checklist = buildChecklist(reservation, eventMetadata, checklistData);
  const completedCount = checklist.filter((c) => c.completed).length;
  const checklistPercent = checklist.length > 0 ? Math.round((completedCount / checklist.length) * 100) : 0;

  /* ─── Primary & secondary CTAs ─── */
  const getPrimaryCTA = () => {
    if (reservation.payment_status === "pago_rechazado")
      return { label: "Actualizar comprobante", icon: Upload, action: () => setShowPaymentDrawer(true) };
    if (
      isPayable &&
      (reservation.payment_status === "no_informado" ||
        reservation.payment_status === "parcial" ||
        reservation.payment_status === "pago_pendiente")
    )
      return { label: "Informar pago", icon: Banknote, action: () => setShowPaymentDrawer(true) };
    return null;
  };

  const getSecondaryCTA = () => {
    if (hasInformedPayment && !isPaymentValidated)
      return { label: "Ver último pago informado", icon: Eye, action: () => setShowPaymentDrawer(true) };
    return null;
  };

  const primaryCTA = getPrimaryCTA();
  const secondaryCTA = getSecondaryCTA();

  /* ─── Pay with Mercado Pago ─── */
  // Mostramos el botón siempre que la reserva permita pagar y haya saldo > 0,
  // tanto en "solicitud_enviada" (Inscripción recibida) como en confirmada con saldo.
  const pendingForMP = Number(reservation.balance_due ?? reservation.amount_total ?? 0);
  // Assisted-trip reservations: the server says whether Mercado Pago may be offered (closed by default).
  const tripMpEnabled = useTripMpEnabled(
    rawReservation.created_by === "public_assisted"
      ? ((rawReservation as { event_id?: string }).event_id ?? eventId)
      : null,
  );
  const canPayWithMP =
    tripMpEnabled === true &&
    isPayable &&
    pendingForMP > 0 &&
    ["no_informado", "parcial", "pago_pendiente", "pago_rechazado"].includes(reservation.payment_status);

  // Seña pendiente: 1) cuota 1 materializada, 2) fallback a eventMetadata.deposit_amount
  const eventDeposit = Number(eventMetadata?.deposit_amount ?? 0);
  const depositRemaining = eventDeposit > 0 ? Math.max(eventDeposit - (reservation.amount_paid || 0), 0) : 0;
  const senaPending = nextInst?.balance_due && nextInst.balance_due > 0 ? nextInst.balance_due : depositRemaining;
  const senaInstallmentNumber = nextInst?.installment_number;

  // Mostrar selector si hay seña pendiente menor al saldo total
  const showMpChoice = senaPending > 0 && senaPending < pendingForMP;

  // Auto-ajuste: si no hay choice válido, forzar "total"
  useEffect(() => {
    if (!showMpChoice && mpChoice === "cuota") setMpChoice("total");
  }, [showMpChoice, mpChoice]);

  const mpAmountToCharge = showMpChoice && mpChoice === "cuota" ? senaPending : pendingForMP;
  const mpInstallmentNumber = showMpChoice && mpChoice === "cuota" ? senaInstallmentNumber : undefined;

  const handlePayWithMP = async () => {
    if (mpLoading) return;
    setMpLoading(true);
    try {
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-event-mp-preference`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          ...(await mpAuthHeader()),
        },
        body: JSON.stringify({
          reservation_id: reservation.id,
          amount: mpAmountToCharge,
          installment_number: mpInstallmentNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.init_point) {
        toast({
          title: "No pudimos abrir Mercado Pago",
          description: data?.error || "Intentá nuevamente en unos segundos.",
          variant: "destructive",
        });
        setMpLoading(false);
        return;
      }
      window.location.href = data.init_point;
    } catch {
      toast({
        title: "Error de conexión con Mercado Pago",
        description: "Revisá tu conexión a internet e intentá nuevamente.",
        variant: "destructive",
      });
      setMpLoading(false);
    }
  };

  // Disparar MP cuando llegó action=pay desde el email y ya tenemos el monto resuelto
  useEffect(() => {
    if (!pendingMpFromEmail) return;
    if (mpLoading) return;
    if (!canPayWithMP || pendingForMP <= 0) return;
    setPendingMpFromEmail(false);
    handlePayWithMP();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingMpFromEmail, canPayWithMP, pendingForMP, mpLoading]);

  /* ─── Load timeline ─── */
  const loadTimeline = async () => {
    if (timeline.length > 0) {
      setShowTimeline(!showTimeline);
      return;
    }
    setLoadingTimeline(true);
    const entries: TimelineEntry[] = [];

    entries.push({
      date: reservation.created_at,
      label: eventType === "record_hora" ? "Inscripción creada" : "Reserva creada",
      type: "reservation",
    });
    if (reservation.confirmed_at)
      entries.push({
        date: reservation.confirmed_at,
        label: eventType === "record_hora" ? "Inscripción confirmada" : "Reserva confirmada",
        type: "status",
      });

    const { data: payments } = await supabase
      .from("reservation_payments" as any)
      .select("id, amount, currency, payment_date, status, created_at")
      .eq("reservation_id", reservation.id)
      .order("created_at", { ascending: true });
    if (payments) {
      (payments as unknown as PaymentRecord[]).forEach((p) => {
        const statusLabel =
          p.status === "validado" ? "Pago validado" : p.status === "rechazado" ? "Pago rechazado" : "Pago informado";
        entries.push({
          date: p.created_at,
          label: statusLabel,
          type: "payment",
          detail: formatPrice(p.amount, p.currency || currency),
        });
      });
    }

    const { data: notifs } = await supabase
      .from("reservation_notifications" as any)
      .select("id, tipo, canal, asunto, created_at")
      .eq("reservation_id", reservation.id)
      .eq("alumno_id", alumnoId)
      .order("created_at", { ascending: true });
    if (notifs) {
      (notifs as unknown as NotificationRecord[]).forEach((n) => {
        const tipoLabel: Record<string, string> = {
          pago_registrado: "Confirmación de pago recibida",
          cuota_pendiente: "Recordatorio de cuota",
          cuota_proxima: "Aviso de próximo vencimiento",
          novedad: "Novedad del equipo",
        };
        entries.push({
          date: n.created_at,
          label: tipoLabel[n.tipo] || n.asunto,
          type: "notification",
          detail: n.canal === "email" ? "por email" : n.canal === "whatsapp" ? "por WhatsApp" : undefined,
        });
      });
    }

    entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    setTimeline(entries);
    setShowTimeline(true);
    setLoadingTimeline(false);
  };

  return (
    <>
      <div className="space-y-4 animate-fade-in">
        <ReschedulingEntry eventId={eventId} reservationId={reservation.id} />

        {/* ═══ 1. STATUS BANNER — human-friendly ═══ */}
        <div className={`rounded-xl border-2 p-5 ${tone.border} ${tone.bg}`}>
          <div className="flex items-start gap-3">
            <div className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${tone.iconBg}`}>
              <StatusIcon className={`w-5 h-5 ${tone.icon}`} />
            </div>
            <div className="flex-1 min-w-0">
              <p className={`text-lg font-heading font-bold leading-snug ${tone.icon}`}>{humanStatus.title}</p>
              {humanStatus.subtitle && (
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{humanStatus.subtitle}</p>
              )}
            </div>
          </div>
        </div>

        {/* ═══ 2. NEXT STEP — prominent CTA area (clickable) ═══ */}
        {nextStep && (
          <button
            type="button"
            onClick={nextStep.action}
            disabled={!nextStep.action}
            className={`w-full rounded-xl p-4 flex items-start gap-3 text-left transition-all ${
              nextStep.urgent
                ? "bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/15"
                : "bg-muted/50 border border-border/50 hover:bg-muted/70"
            } ${nextStep.action ? "active:scale-[0.99] cursor-pointer" : "cursor-default"}`}
          >
            <ArrowRight
              className={`w-5 h-5 mt-0.5 shrink-0 ${nextStep.urgent ? "text-amber-400" : "text-muted-foreground"}`}
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-heading font-semibold text-foreground uppercase tracking-wide mb-1">
                Próximo paso
              </p>
              <p className={`text-sm leading-relaxed ${nextStep.urgent ? "text-amber-200" : "text-muted-foreground"}`}>
                {nextStep.text}
              </p>
            </div>
            {nextStep.action && (
              <ChevronRight
                className={`w-5 h-5 mt-0.5 shrink-0 ${nextStep.urgent ? "text-amber-400" : "text-muted-foreground"}`}
              />
            )}
          </button>
        )}

        {showRiminiPayment && paymentPolicy && <RiminiPaymentDetails policy={paymentPolicy} />}

        {/* ═══ 3. PRIMARY CTA ═══ */}
        {canPayWithMP && showMpChoice && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMpChoice("cuota")}
              className={`rounded-lg border p-3 text-left transition ${
                mpChoice === "cuota"
                  ? "border-primary bg-primary/10"
                  : "border-border/60 bg-muted/20 hover:border-primary/40"
              }`}
            >
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-heading">
                {nextInst
                  ? nextInst.installment_number === 1
                    ? "Seña / 1ª cuota"
                    : `Cuota ${nextInst.installment_number}`
                  : "Seña"}
              </div>
              <div className="text-sm font-semibold text-foreground mt-1">{formatPrice(senaPending, currency)}</div>
              {nextInst?.due_date && (
                <div className="text-[10px] text-muted-foreground mt-0.5">
                  Vence{" "}
                  {new Date(nextInst.due_date + "T12:00:00").toLocaleDateString("es-AR", {
                    day: "numeric",
                    month: "short",
                  })}
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={() => setMpChoice("total")}
              className={`rounded-lg border p-3 text-left transition ${
                mpChoice === "total"
                  ? "border-primary bg-primary/10"
                  : "border-border/60 bg-muted/20 hover:border-primary/40"
              }`}
            >
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-heading">Pagar total</div>
              <div className="text-sm font-semibold text-foreground mt-1">{formatPrice(pendingForMP, currency)}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">Saldo completo</div>
            </button>
          </div>
        )}
        {termsPending && (
          <StudentTermsPendingBanner
            reservationId={reservation.id}
            eventId={eventId}
            onAccepted={() => {
              setTermsPending(false);
              setTermsTick((t) => t + 1);
              onPaymentReported();
            }}
          />
        )}
        {transferBlocked && !termsPending && (reservation.balance_due ?? 0) > 0 && (
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
            Administración se pondrá en contacto para coordinar el saldo.
          </div>
        )}
        {canPayWithMP && !transferBlocked && (
          <Button variant="gold" className="w-full h-12 text-sm" onClick={handlePayWithMP} disabled={mpLoading}>
            {mpLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Abriendo Mercado Pago...
              </>
            ) : (
              <>
                <CreditCard className="w-4 h-4 mr-2" />
                {showMpChoice
                  ? `Pagar ${formatPrice(mpAmountToCharge, currency)} con Mercado Pago`
                  : "Pagar con Mercado Pago"}
              </>
            )}
          </Button>
        )}
        {/* Pagar por transferencia — visible siempre que haya saldo */}
        {(reservation.balance_due ?? 0) > 0 && !transferBlocked && (
          <Button variant="outline" className="w-full h-12 text-sm" onClick={() => setShowTransferDrawer(true)}>
            <Landmark className="w-4 h-4 mr-2" />
            Pagar por transferencia
          </Button>
        )}
        {primaryCTA && (
          <Button
            variant={canPayWithMP ? "outline" : "gold"}
            className="w-full h-12 text-sm"
            onClick={primaryCTA.action}
          >
            <primaryCTA.icon className="w-4 h-4 mr-2" />
            {canPayWithMP ? "O informar otro medio de pago" : primaryCTA.label}
          </Button>
        )}

        {/* Secondary CTA */}
        {secondaryCTA && (
          <Button variant="outline" size="sm" className="w-full text-xs" onClick={secondaryCTA.action}>
            <secondaryCTA.icon className="w-3.5 h-3.5 mr-1.5" /> {secondaryCTA.label}
          </Button>
        )}

        {/* ═══ 4a. SIMPLE FINANCIAL SUMMARY (school events) ═══ */}
        {!isTripLike && total > 0 && (
          <div className="glass-card rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              <h3 className="font-heading font-semibold text-sm text-foreground uppercase tracking-wide">
                Pago del evento
              </h3>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-muted/40 rounded-lg p-2.5">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Total</p>
                <p className="text-sm font-heading font-bold text-foreground">{formatPrice(total, currency)}</p>
              </div>
              <div className="bg-emerald-500/10 rounded-lg p-2.5">
                <p className="text-[10px] text-emerald-400 uppercase tracking-wide mb-0.5">Abonado</p>
                <p className="text-sm font-heading font-bold text-emerald-400">{formatPrice(paid, currency)}</p>
              </div>
              <div
                className={`rounded-lg p-2.5 ${(reservation.balance_due ?? total - paid) > 0 ? "bg-amber-500/10" : "bg-emerald-500/10"}`}
              >
                <p
                  className={`text-[10px] uppercase tracking-wide mb-0.5 ${(reservation.balance_due ?? total - paid) > 0 ? "text-amber-400" : "text-emerald-400"}`}
                >
                  Saldo
                </p>
                <p
                  className={`text-sm font-heading font-bold ${(reservation.balance_due ?? total - paid) > 0 ? "text-amber-400" : "text-emerald-400"}`}
                >
                  {formatPrice(reservation.balance_due ?? Math.max(total - paid, 0), currency)}
                </p>
              </div>
            </div>
            <PendingPaymentsNote payments={pendingPayments} eventCurrency={currency} />
          </div>
        )}

        {/* ═══ 4. FINANCIAL SUMMARY (trip-like) ═══ */}
        {isTripLike && total > 0 && (
          <div className="glass-card rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              <h3 className="font-heading font-semibold text-sm text-foreground uppercase tracking-wide">
                Resumen de pago
              </h3>
            </div>

            {/* Progress bar */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">{paidPercent}% abonado</span>
                <span className="text-muted-foreground font-medium">
                  {formatPrice(paid, currency)} / {formatPrice(total, currency)}
                </span>
              </div>
              <Progress value={paidPercent} className="h-2.5" />
            </div>

            {/* Main amounts */}
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-muted/40 rounded-lg p-3">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">Total</p>
                <p className="text-sm font-heading font-bold text-foreground">{formatPrice(total, currency)}</p>
              </div>
              <div className="bg-emerald-500/10 rounded-lg p-3">
                <p className="text-[10px] text-emerald-400 uppercase tracking-wide mb-1">Abonado</p>
                <p className="text-sm font-heading font-bold text-emerald-400">{formatPrice(paid, currency)}</p>
              </div>
              <div
                className={`rounded-lg p-3 ${(reservation.balance_due ?? 0) > 0 ? "bg-amber-500/10" : "bg-emerald-500/10"}`}
              >
                <p
                  className={`text-[10px] uppercase tracking-wide mb-1 ${(reservation.balance_due ?? 0) > 0 ? "text-amber-400" : "text-emerald-400"}`}
                >
                  Saldo
                </p>
                <p
                  className={`text-sm font-heading font-bold ${(reservation.balance_due ?? 0) > 0 ? "text-amber-400" : "text-emerald-400"}`}
                >
                  {formatPrice(reservation.balance_due ?? 0, currency)}
                </p>
              </div>
            </div>

            <PendingPaymentsNote payments={pendingPayments} eventCurrency={currency} />

            {/* Next due date */}
            {nextDueDate && (reservation.balance_due ?? 0) > 0 && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/30 border border-border/30">
                <CalendarDays className="w-4 h-4 text-primary shrink-0" />
                <p className="text-xs text-muted-foreground">
                  Próximo vencimiento: <span className="text-foreground font-semibold">{nextDueDate}</span>
                </p>
              </div>
            )}

            {/* Real installments plan (Module 4) — nunca en canceladas/rechazadas */}
            {!isReservaSinDeuda(reservation.reservation_status) && (
              <StudentInstallmentsPlan
                ref={planRef}
                reservationId={reservation.id}
                currency={currency}
                amountTotal={reservation.amount_total || 0}
                amountPaid={reservation.amount_paid || 0}
                balanceDue={reservation.balance_due ?? 0}
                defaultExpanded={!!nextStep?.urgent && nextStep?.action === scrollToPlan}
                onReportPayment={(instId) => {
                  setPreselectedInstallmentId(instId ?? null);
                  setShowPaymentDrawer(true);
                }}
                onPayWithMP={
                  tripMpEnabled !== true
                    ? undefined
                    : async (inst) => {
                        if (mpLoading) return;
                        setMpLoading(true);
                        try {
                          const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-event-mp-preference`;
                          const res = await fetch(url, {
                            method: "POST",
                            headers: {
                              "Content-Type": "application/json",
                              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
                              ...(await mpAuthHeader()),
                            },
                            body: JSON.stringify({
                              reservation_id: reservation.id,
                              amount: inst.amount,
                              installment_number: inst.installment_number,
                            }),
                          });
                          const data = await res.json();
                          if (!res.ok || !data?.init_point) {
                            toast({
                              title: "No pudimos abrir Mercado Pago",
                              description: data?.error || "Intentá nuevamente en unos segundos.",
                              variant: "destructive",
                            });
                            setMpLoading(false);
                            return;
                          }
                          window.location.href = data.init_point;
                        } catch {
                          toast({
                            title: "Error de conexión con Mercado Pago",
                            description: "Revisá tu conexión a internet e intentá nuevamente.",
                            variant: "destructive",
                          });
                          setMpLoading(false);
                        }
                      }
                }
              />
            )}

            {/* Legacy metadata installments fallback (old events without materialized installments) */}
            {installments.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border/50 legacy-installments-fallback">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Cuotas pagadas</span>
                  <span className="font-semibold text-foreground">
                    {paidInstallments} de {installments.length}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {installments.map((inst, idx) => {
                    const instAmount = parseFloat(inst.amount || "0");
                    const accBefore = installments.slice(0, idx).reduce((s, c) => s + (parseFloat(c.amount) || 0), 0);
                    const isPaidInst = (reservation.amount_paid || 0) >= accBefore + instAmount;
                    const isOverdueInst = inst.due_date && new Date(inst.due_date) < new Date() && !isPaidInst;
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs ${
                          isPaidInst
                            ? "bg-emerald-500/10 border border-emerald-500/20"
                            : isOverdueInst
                              ? "bg-destructive/10 border border-destructive/20"
                              : "bg-muted/40 border border-border/30"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {isPaidInst ? (
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                          )}
                          <span className="font-medium">{inst.label || `Cuota ${idx + 1}`}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{formatPrice(instAmount, currency)}</span>
                          {inst.due_date && (
                            <span className={isOverdueInst ? "text-destructive" : "text-muted-foreground"}>
                              {new Date(inst.due_date + "T12:00:00").toLocaleDateString("es-AR", {
                                day: "numeric",
                                month: "short",
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* (Bloque "Progreso de tu reserva" eliminado — la info se muestra como chip de verificación y en el historial.) */}

        {/* ═══ 5.b TU PAQUETE Y ALOJAMIENTO ═══ */}
        {isTripLike &&
          lodging &&
          (lodging.package_nombre || lodging.room_nombre) &&
          !["cancelada", "rechazada"].includes(reservation.reservation_status) && (
            <div className="glass-card rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-primary" />
                <h3 className="font-heading font-semibold text-sm text-foreground uppercase tracking-wide">
                  Tu paquete
                </h3>
              </div>
              {lodging.package_nombre && <p className="text-sm font-bold text-foreground">{lodging.package_nombre}</p>}
              {lodging.room_nombre ? (
                <div className="rounded-lg bg-muted/40 p-3 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <BedDouble className="w-4 h-4 text-primary" />
                    <p className="text-sm font-semibold text-foreground">{lodging.room_nombre}</p>
                    {lodging.room_tipo && (
                      <Badge variant="outline" className="text-[10px]">
                        {lodging.room_tipo}
                      </Badge>
                    )}
                    {lodging.room_genero && lodging.room_genero !== "mixta" && (
                      <Badge variant="outline" className="text-[10px]">
                        {lodging.room_genero}
                      </Badge>
                    )}
                  </div>
                  {(lodging.roommates ?? []).length > 0 ? (
                    <div className="space-y-1">
                      <p className="text-[10px] uppercase text-muted-foreground flex items-center gap-1">
                        <Users className="w-3 h-3" /> Compañeros asignados
                      </p>
                      <ul className="text-xs text-foreground list-disc pl-4">
                        {(lodging.roommates ?? []).map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Por ahora no hay otros participantes asignados a tu habitación.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Tu alojamiento todavía no fue asignado. Te avisamos apenas esté definido.
                </p>
              )}
            </div>
          )}

        {/* Slot del evento (p. ej. "¿Querés cambiar tu paquete?") justo debajo de "Tu paquete" */}
        {afterPackageSlot}

        {isTripLike && <TripAdditionalDayQuestion reservationId={reservation.id} />}
        {isTripLike && <ExtraMealsSurveyCard reservationId={reservation.id} />}
        {/* ═══ 6. TRIP PREPARATION CHECKLIST ═══ */}
        {isTripLike && checklist.length > 0 && !["cancelada", "rechazada"].includes(reservation.reservation_status) && (
          <div className="glass-card rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-semibold text-sm text-foreground uppercase tracking-wide">
                Preparación del viaje
              </h3>
              <Badge variant="outline" className="text-[10px]">
                {completedCount} de {checklist.length}
              </Badge>
            </div>

            <Progress value={checklistPercent} className="h-2" />

            <div className="space-y-2">
              {checklist.map((item) => {
                const isClickable = item.actionType !== "none" && !item.completed;
                const handleClick = () => {
                  if (item.actionType === "bike") setShowBikeDrawer(true);
                  else if (item.actionType === "pedals") setShowPedalsDrawer(true);
                  else if (item.actionType === "payment") scrollToPlan();
                  else if (item.actionType === "extras") openFirstPrepDrawer();
                  else if (item.actionType === "food") setShowFoodDrawer(true);
                  else if (item.actionType === "choice") openChoice(item.id);
                  else if (item.actionType === "document" && item.id === "pasaje") setShowTransportDrawer(true);
                  else if (item.actionType === "document") {
                    const configs: Record<
                      string,
                      { title: string; description: string; helpText: string; icon: React.ReactNode }
                    > = {
                      seguro: {
                        title: "Seguro viajero",
                        description: "Adjuntá tu póliza de seguro",
                        helpText: "Subí tu póliza de seguro de viaje. Es un requisito importante para tu seguridad.",
                        icon: <ShieldCheck className="w-5 h-5 text-primary" />,
                      },
                    };
                    const cfg = configs[item.id] || {
                      title: item.label,
                      description: item.description,
                      helpText: "",
                      icon: <FileText className="w-5 h-5 text-primary" />,
                    };
                    setDocDrawer({ open: true, stepKey: item.id, ...cfg });
                  }
                };

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.actionType !== "none" ? handleClick : undefined}
                    disabled={item.actionType === "none"}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg transition-all text-left ${
                      item.completed
                        ? "bg-emerald-500/5 border border-emerald-500/20"
                        : item.actionType !== "none"
                          ? "bg-muted/30 border border-border/30 hover:bg-muted/50 hover:border-primary/30 active:scale-[0.98] cursor-pointer"
                          : "bg-muted/20 border border-border/20 opacity-60"
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                        item.completed ? "bg-emerald-500/20" : "bg-muted"
                      }`}
                    >
                      {item.completed ? (
                        <CheckCircle className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <item.icon className="w-3.5 h-3.5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm ${item.completed ? "text-emerald-400" : "text-foreground font-medium"}`}>
                        {item.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground">{item.description}</p>
                    </div>
                    {item.completed ? (
                      <span className="text-[10px] text-emerald-400 font-medium shrink-0">Listo</span>
                    ) : item.actionType !== "none" ? (
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ═══ 7. ADMIN NOTES ═══ */}
        {(reservation.admin_notes || reservation.notas) && (
          <div className="glass-card rounded-xl p-4">
            <p className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Mensaje del equipo:</span>{" "}
              {reservation.admin_notes || reservation.notas}
            </p>
          </div>
        )}

        {/* ═══ 8. TIMELINE / HISTORY ═══ */}
        <button
          onClick={loadTimeline}
          className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-muted/30 border border-border/30 hover:bg-muted/50 transition-colors text-sm"
        >
          <span className="flex items-center gap-2 text-muted-foreground">
            <CalendarDays className="w-4 h-4" />
            <span className="font-medium">
              {eventType === "record_hora" ? "Historial de mi inscripción" : "Historial de mi reserva"}
            </span>
          </span>
          {loadingTimeline ? (
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          ) : showTimeline ? (
            <ChevronUp className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          )}
        </button>

        {showTimeline && timeline.length > 0 && (
          <div className="space-y-0 pl-2">
            {timeline.map((entry, i) => {
              const typeIcon: Record<string, typeof CheckCircle> = {
                reservation: Shield,
                payment: Banknote,
                notification: Bell,
                status: CheckCircle,
              };
              const Icon = typeIcon[entry.type] || Clock;
              return (
                <div key={i} className="flex gap-3 relative">
                  <div className="flex flex-col items-center">
                    <div className="w-6 h-6 rounded-full bg-muted/60 flex items-center justify-center shrink-0 z-10">
                      <Icon className="w-3 h-3 text-muted-foreground" />
                    </div>
                    {i < timeline.length - 1 && <div className="w-px flex-1 bg-border/50" />}
                  </div>
                  <div className="pb-4 min-w-0">
                    <p className="text-xs font-medium text-foreground">{entry.label}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {new Date(entry.date).toLocaleDateString("es-AR", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      {entry.detail && ` · ${entry.detail}`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {showTimeline && timeline.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-2">Sin actividad registrada aún.</p>
        )}

        {!hideHelpAndCancel && (
          <>
            {/* ═══ 9. HELP SECTION ═══ */}
            <div className="glass-card rounded-xl overflow-hidden">
              <button
                onClick={() => setShowHelp(!showHelp)}
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors text-sm"
              >
                <span className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-primary" />
                  <span className="font-heading font-semibold text-foreground">¿Necesitás ayuda?</span>
                </span>
                {showHelp ? (
                  <ChevronUp className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted-foreground" />
                )}
              </button>
              {showHelp && (
                <div className="px-4 pb-4 space-y-3">
                  {eventType === "record_hora" ? (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Si tenés dudas sobre tu inscripción, el pago, el check-in o la carga de tu resultado, podés
                        escribirnos por WhatsApp.
                      </p>
                      <a
                        href={buildWhatsAppUrl(buildRecordHoraHelpMessage({ alumnoNombre, fechaEvento: eventDate }))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block"
                      >
                        <Button variant="outline" size="sm" className="w-full text-xs">
                          <MessageCircle className="w-3.5 h-3.5 mr-1.5" /> Escribir por WhatsApp
                        </Button>
                      </a>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Consultanos por dudas sobre pagos, bicicleta, pedales, documentación o cualquier tema del viaje.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {reglamentoUrl && (
                          <a href={reglamentoUrl} target="_blank" rel="noopener noreferrer" className="flex-1">
                            <Button variant="outline" size="sm" className="w-full text-xs">
                              <FileText className="w-3.5 h-3.5 mr-1.5" /> Reglamento
                            </Button>
                          </a>
                        )}
                        {whatsappUrl && (
                          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="flex-1">
                            <Button variant="outline" size="sm" className="w-full text-xs">
                              <MessageCircle className="w-3.5 h-3.5 mr-1.5" /> Chatear por WhatsApp
                            </Button>
                          </a>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* ═══ 10. CANCEL ═══ */}
            {canCancel && (
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs text-destructive/80 border-destructive/20 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40 mt-2"
                onClick={() => setShowCancelDrawer(true)}
              >
                <X className="w-3.5 h-3.5 mr-1.5" /> Cancelar reserva
              </Button>
            )}
          </>
        )}

        {eventId === RIMINI_ID
          ? !cancellationPolicy.allow_cancellation &&
            rawReservation.created_by !== "public_assisted" && <RiminiWithdrawal reservation={reservation} />
          : paymentPolicy?.external_portal && <EventPaymentPolicyNotice policy={paymentPolicy} titled />}

        {/* Request date */}
        <p className="text-[10px] text-muted-foreground/50 text-center">
          {eventType === "record_hora" ? "Inscripción creada" : "Reserva creada"} el{" "}
          {new Date(reservation.created_at).toLocaleDateString("es-AR", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </p>
      </div>

      <ReportPaymentDrawer
        open={showPaymentDrawer}
        onOpenChange={(o) => {
          setShowPaymentDrawer(o);
          if (!o) {
            setPreselectedInstallmentId(null);
            setPaymentMode(undefined);
            setPaymentMethodInit(undefined);
            setPaymentCurrencyInit(undefined);
            setPaymentAmountInit(undefined);
          }
        }}
        reservation={reservation}
        alumnoId={alumnoId}
        currency={currency}
        onSuccess={onPaymentReported}
        preselectedInstallmentId={preselectedInstallmentId}
        initialMode={paymentMode === "cash" ? "cash_announce" : paymentMode === "paid" ? "paid" : undefined}
        initialMethod={paymentMethodInit}
        paymentPolicy={paymentPolicy}
        initialCurrency={paymentCurrencyInit}
        initialAmount={paymentAmountInit}
      />

      <PayByTransferDrawer
        open={showTransferDrawer}
        onOpenChange={setShowTransferDrawer}
        reservationId={reservation.id}
        currency={currency}
        balanceDue={reservation.balance_due ?? 0}
        paymentPolicy={paymentPolicy}
        onProceedToUploadProof={(amt, cur) => {
          if (cur) {
            setPaymentCurrencyInit(cur);
            setPaymentAmountInit(amt);
          }
          setPaymentMode("paid");
          setPaymentMethodInit("transferencia");
          setShowPaymentDrawer(true);
        }}
      />

      <CancelReservationDrawer
        open={showCancelDrawer}
        onOpenChange={setShowCancelDrawer}
        reservationId={reservation.id}
        eventTitle={eventTitle}
        eventDate={eventDate}
        cancellationPolicy={cancellationPolicy}
        onCancelled={onPaymentReported}
      />

      <TripBikeDrawer
        open={showBikeDrawer}
        onOpenChange={setShowBikeDrawer}
        reservationId={reservation.id}
        alumnoId={alumnoId}
        onSaved={loadChecklistData}
      />

      <TripPedalsDrawer
        open={showPedalsDrawer}
        onOpenChange={setShowPedalsDrawer}
        reservationId={reservation.id}
        alumnoId={alumnoId}
        onSaved={loadChecklistData}
      />

      <TripTransportDrawer
        open={showTransportDrawer}
        onOpenChange={setShowTransportDrawer}
        reservationId={reservation.id}
        alumnoId={alumnoId}
        onSaved={loadChecklistData}
      />

      <TripDocumentDrawer
        open={docDrawer.open}
        onOpenChange={(open) => setDocDrawer((prev) => ({ ...prev, open }))}
        reservationId={reservation.id}
        alumnoId={alumnoId}
        stepKey={docDrawer.stepKey}
        title={docDrawer.title}
        description={docDrawer.description}
        icon={docDrawer.icon}
        helpText={docDrawer.helpText}
        onSaved={loadChecklistData}
      />

      <TripChoiceSurveyDrawer
        open={!!choiceSurvey}
        onOpenChange={(v) => {
          if (!v) setChoiceSurvey(null);
        }}
        survey={choiceSurvey}
        reservationId={reservation.id}
        alumnoId={(reservation as any).alumno_id ?? alumnoId}
        currentAnswer={
          choiceSurvey ? (checklistData[choiceSurveyStepKey(choiceSurvey.key)]?.data?.respuesta ?? null) : null
        }
        onSaved={loadChecklistData}
      />
      <TripFoodSurveyDrawer
        open={showFoodDrawer}
        onOpenChange={setShowFoodDrawer}
        reservationId={reservation.id}
        alumnoId={alumnoId}
        onSaved={loadChecklistData}
      />

      <TripExtrasDrawer
        open={showExtrasDrawer}
        onOpenChange={setShowExtrasDrawer}
        reservationId={reservation.id}
        alumnoId={alumnoId}
        eventId={eventId}
        eventCurrency={currency}
        onSaved={() => {
          loadChecklistData();
          onPaymentReported();
        }}
      />
    </>
  );
};

const PendingPaymentsNote = ({
  payments,
  eventCurrency,
}: {
  payments: Array<{
    id: string;
    original_amount: number;
    original_currency: string;
    review_notes: string | null;
    status: string;
  }>;
  eventCurrency: string;
}) => {
  const informed = payments.filter((p) => p.status === "informado");
  const rejected = payments.filter((p) => p.status === "rechazado");
  if (informed.length === 0 && rejected.length === 0) return null;
  return (
    <div className="mt-3 space-y-1.5">
      {informed.map((p) => (
        <div
          key={p.id}
          className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-md px-2.5 py-1.5"
        >
          ⏳ Pago informado de <strong>{formatPrice(p.original_amount, p.original_currency)}</strong> pendiente de
          reconocer en {eventCurrency}. No reduce tu saldo hasta validación.
        </div>
      ))}
      {rejected.map((p) => (
        <div
          key={p.id}
          className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/20 rounded-md px-2.5 py-1.5"
        >
          ❌ Pago de {formatPrice(p.original_amount, p.original_currency)} rechazado
          {p.review_notes ? `: ${p.review_notes}` : "."}
        </div>
      ))}
    </div>
  );
};

const AssistedOrNativeReservationCard = (props: ReservationStatusCardProps) => {
  // The server decides whether this trip charges through the standard circuit.
  const nativeFlow = useTripNativeFlow((props.reservation as { event_id?: string }).event_id);
  if (nativeFlow === undefined) return <p role="status">Consultando tu reserva…</p>;
  // Confirmed by the earlier assisted circuit: stored state is kept, shown as confirmed.
  const reservation =
    props.reservation.reservation_status === "confirmada"
      ? { ...props.reservation, reservation_status: "reserva_confirmada" }
      : props.reservation;
  return nativeFlow ? (
    <div className="space-y-5">
      <StandardReservationStatusCard {...props} reservation={reservation} />
      <TripCampPrep reservationId={props.reservation.id} />
    </div>
  ) : (
    <StudentTripAssistedReceipt key={props.reservation.id} reservationId={props.reservation.id} />
  );
};

const ReservationStatusCard = (props: ReservationStatusCardProps) =>
  props.reservation.created_by === "public_assisted" ? (
    <AssistedOrNativeReservationCard {...props} />
  ) : (
    <StandardReservationStatusCard {...props} />
  );

export default ReservationStatusCard;
