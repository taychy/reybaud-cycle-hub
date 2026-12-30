import {
  INSTITUTIONAL_WHATSAPP_URL, accessSummary, catalogPriceUnit, installmentNote, isManagedContract, isOfferedToStudent,
  offersInstallments, openPlanIds,
} from "@/lib/portalPagos";
import { ADVANCE_CHANGED, recheckAdvance, type AdvanceSelection } from "@/lib/advanceCheckout";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPendingSubscriptionQuote } from "@/lib/pendingSubscriptionQuote";
import { formatPrice } from "@/lib/currency";
import { useStudentDiscounts } from "@/hooks/useStudentDiscounts";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { calendarMonthPeriod, resolvePurchasePeriod, monthLabel, endOfCalendarMonth } from "@/lib/subscriptionPeriod";
import { businessToday } from "@/lib/businessTime";
import { useTarifasVigentes } from "@/hooks/useTarifasVigentes";
import { withTarifaVigente } from "@/lib/tarifaVigente";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Check, X, ArrowLeft, AlertTriangle, MessageSquare, CheckCircle, LogOut } from "lucide-react";
import logo from "@/assets/logo.png";
import CardPaymentForm from "@/components/CardPaymentForm";
import CheckoutProgress from "@/components/checkout/CheckoutProgress";
import CheckoutSummaryCard from "@/components/checkout/CheckoutSummaryCard";
import CheckoutModalityStep from "@/components/checkout/CheckoutModalityStep";
import CheckoutMethodStep from "@/components/checkout/CheckoutMethodStep";
import CheckoutConfirmStep from "@/components/checkout/CheckoutConfirmStep";
import ManualPaymentConfirm from "@/components/checkout/ManualPaymentConfirm";
import { getEffectiveSubStatus } from "@/lib/subscriptionStatus";
import { resolveGrupalBlock } from "@/lib/grupalSelectionBlock";
import { getEarlyRenewal, setEarlyRenewal, computeNextPeriodFromFechaFin, clearEarlyRenewal, formatLocalDate, revalidateEarlyRenewalSource } from "@/lib/earlyRenewal";
import { tryReuseExistingSubscription, clearReuseSubId, getReuseSubId, expireStaleSubs, closeOrphanPendingSubs, setReuseSubId } from "@/lib/paymentReuseSub";
import PausaConfirmDialog from "@/components/PausaConfirmDialog";
import ReingresoPeriodStep from "@/components/checkout/ReingresoPeriodStep";
import {
  parseReingresoContext,
  needsPeriodChoice,
  effectivePurchasePeriod,
  existingSubForPeriod,
  type ReingresoContext,
  type ReingresoOption,
} from "@/lib/reingreso";

interface Plan {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  frecuencia: string;
  moneda?: string;
  tipo?: string;
  categoria?: string;
  precio_promocional?: number | null;
  cuotas_cantidad?: number | null;
  cuota_valor?: number | null;
  whatsapp_url?: string | null;
  max_inscripciones?: number | null;
  inscripciones_actuales?: number;
  imagen_url?: string | null;
  features?: { text: string; included: boolean }[] | null;
}


interface PreviousSubInfo {
  planId: string;
  planName: string;
  fechaFin: string;
  canceladaAt?: string | null;
  estado?: string;
}

const frecuenciaLabels: Record<string, string> = {
  mensual_libre: "Acceso ilimitado",
  "2x_semana": "2 veces por semana",
  "1x_semana": "1 vez por semana",
};

import type { DeclaredPaymentMethod } from "@/components/checkout/CheckoutMethodStep";

type PaymentMethod = DeclaredPaymentMethod;
type CheckoutStep = "select-plan" | "select-period" | "select-modality" | "select-method" | "confirm" | "processing" | "card-form";

const PlanSelection = () => {
  const navigate = useNavigate();
  const advance = (useLocation().state?.advance ?? null) as AdvanceSelection | null;
  const checking = useRef(false);
  // Identidad del checkout. Arranca del valor guardado (para no romper la sesión
  // persistente ni el flujo de registro sin login), pero si hay sesión activa se
  // valida contra la ficha real de esa sesión: nunca se le cobra una renovación
  // al alumno equivocado por un localStorage viejo de un dispositivo compartido.
  const [alumnoId, setAlumnoId] = useState<string | null>(() =>
    localStorage.getItem("registro_alumno_id"),
  );

  useEffect(() => {
    let cancel = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user || cancel) return; // sin sesión: flujo de registro, no forzamos login
      const email = (user.email || "").toLowerCase();
      const { data: ficha } = await supabase
        .from("alumnos")
        .select("id")
        .or(`user_id.eq.${user.id}${email ? `,email.eq.${email}` : ""}`)
        .limit(1)
        .maybeSingle();
      const sessionAlumnoId = (ficha as any)?.id as string | undefined;
      if (cancel || !sessionAlumnoId) return;
      setAlumnoId((prev) => {
        if (prev === sessionAlumnoId) return prev;
        console.warn("[PlanSelection] alumno_id de localStorage no coincide con la sesión; se usa el de la sesión");
        localStorage.setItem("registro_alumno_id", sessionAlumnoId);
        return sessionAlumnoId;
      });
    })();
    return () => {
      cancel = true;
    };
  }, []);
  const isRenewal = localStorage.getItem("alumno_renewal") === "1";
  const isFromVacation = localStorage.getItem("alumno_from_vacation") === "1";
  const upgradeFromSubId = localStorage.getItem("upgrade_from_sub_id");
  const upgradePreselectPlanId = localStorage.getItem("upgrade_preselect_plan_id");
  // Un cambio de plan del PERÍODO ACTUAL (upgrade) nunca debe leer el contexto de
  // renovación anticipada: si quedó una bandera vieja de "próximo período", la ignoramos.
  // getEarlyRenewal() ya descarta contextos vencidos (TTL 24h) o de un mes pasado.
  const [earlyRenewal, setEarlyRenewalCtx] = useState(() =>
    upgradeFromSubId ? null : getEarlyRenewal()
  );
  const isEarlyRenewal = !!earlyRenewal;


  const vacationPreselectPlanId = advance?.planId ?? localStorage.getItem("alumno_preselect_plan_id");
  const [rawPlanes, setPlanes] = useState<Plan[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Plan de un contrato propio que llega desde Mis planes y pagos para continuar su pago.
  const [managedPlanId] = useState<string | null>(() =>
    advance?.planId ?? (localStorage.getItem("alumno_pay_pending_skip") === "1" ? localStorage.getItem("alumno_preselect_plan_id") : null));
  const [managedOnlyIds, setManagedOnlyIds] = useState<Set<string>>(new Set());
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<CheckoutStep>("select-plan");
  const [modality, setModality] = useState<"total" | "cuotas" | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [otherMethodDetail, setOtherMethodDetail] = useState<string | null>(null);
  const [previousSub, setPreviousSub] = useState<PreviousSubInfo | null>(null);
  const [renewalContextLoaded, setRenewalContextLoaded] = useState(!isRenewal);
  // Reingreso: si el alumno viene de una baja o de un corte de continuidad, el
  // período NO se infiere — se lo pedimos explícitamente y lo guardamos en backend.
  const [reingresoCtx, setReingresoCtx] = useState<ReingresoContext | null>(null);
  const [chosenPeriod, setChosenPeriod] = useState<ReingresoOption | null>(null);
  const [reingresoSeleccionId, setReingresoSeleccionId] = useState<string | null>(null);

  useEffect(() => {
    if (!alumnoId) return;
    let cancel = false;
    (async () => {
      const { data, error: ctxErr } = await supabase.rpc("get_reingreso_checkout_context" as any, {
        p_alumno_id: alumnoId,
      });
      if (cancel || ctxErr) return;
      setReingresoCtx(parseReingresoContext(data));
    })();
    return () => {
      cancel = true;
    };
  }, [alumnoId]);
  const [notifyDone, setNotifyDone] = useState(false);
  const [notifyProcessing, setNotifyProcessing] = useState(false);
  const [activeGrupalPlan, setActiveGrupalPlan] = useState<{ planId: string; planName: string; subId?: string; estado?: string; fechaFin?: string | null } | null>(null);
  // Bloqueo mostrado junto a la tarjeta tocada (no al pie de la lista).
  const [cardBlock, setCardBlock] = useState<{ planId: string; offerNextPeriod: boolean } | null>(null);
  const [activePausaPlan, setActivePausaPlan] = useState<{ planId: string; planName: string; fechaFin: string | null } | null>(null);
  const [scheduleAfterPausa, setScheduleAfterPausa] = useState(false);
  // Precio mostrado = tarifa vigente para el período que se compra (misma regla del servidor).
  const inferredPricingStart = advance?.fechaInicio ?? effectivePurchasePeriod(
    resolvePurchasePeriod({
      earlyRenewalPeriod: earlyRenewal ? { fechaInicio: earlyRenewal.fechaInicio, fechaFin: earlyRenewal.fechaFin } : null,
      coveredUntil: previousSub?.fechaFin ?? null,
    }),
    chosenPeriod,
  ).fechaInicio;
  const quoteEnabled = !!alumnoId && !!selected && !upgradeFromSubId && !scheduleAfterPausa && !earlyRenewal;
  const quoteSubId = advance ? advance.subId : getReuseSubId();
  const pendingQuoteQuery = useQuery({
    queryKey: ["pending-subscription-checkout", alumnoId, selected, quoteSubId, inferredPricingStart],
    enabled: quoteEnabled,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      if (!alumnoId || !selected) return null;
      const quote = await getPendingSubscriptionQuote(alumnoId, selected, quoteSubId, inferredPricingStart);
      if (advance && (!quote || quote.id !== advance.subId || quote.plan_id !== advance.planId ||
          quote.fecha_inicio !== advance.fechaInicio || quote.fecha_fin !== advance.fechaFin)) throw new Error(ADVANCE_CHANGED);
      return quote;
    },
  });
  const pendingQuote = quoteEnabled ? pendingQuoteQuery.data : null;
  const pricingStart = pendingQuote?.fecha_inicio ?? inferredPricingStart;
  const tarifasVigentes = useTarifasVigentes("plan", rawPlanes.map((p) => p.id), pricingStart);
  const tariffReady = advance ? !!pendingQuote || (selected === advance.planId && tarifasVigentes[advance.planId] != null)
    : rawPlanes.length > 0 && rawPlanes.every(p => tarifasVigentes[p.id] != null);
  const checkoutReady = tariffReady && (!quoteEnabled || (!pendingQuoteQuery.isPending && !pendingQuoteQuery.isFetching && !pendingQuoteQuery.error));
  const planes = useMemo(() => withTarifaVigente(rawPlanes, tarifasVigentes), [rawPlanes, tarifasVigentes]);
  // El alumno decide arrancar el plan nuevo recién cuando termine la pausa (renovación al próximo período).

  // Cuando el alumno elige una pausa, almacenamos la fecha de regreso confirmada en el diálogo.
  // Esto fuerza fecha_fin de la suscripción al valor elegido (en vez del fin de mes habitual).
  const [pausaFechaRegreso, setPausaFechaRegreso] = useState<string | null>(null);
  const [pausaTipo, setPausaTipo] = useState<"lesion" | "vacaciones" | null>(null);
  const [pausaMotivo, setPausaMotivo] = useState<string>("");
  const [pausaDialogPlanId, setPausaDialogPlanId] = useState<string | null>(null);
  // Cuando el bloqueo se debe a una pausa vigente, ofrecemos terminarla en el momento.
  const [pausaBlocked, setPausaBlocked] = useState(false);
  const [endingPausa, setEndingPausa] = useState(false);
  const isUpgradeFlow = !!upgradeFromSubId && !!upgradePreselectPlanId;
  // Llegada desde "Pausar" (portal o mail): se muestra solo el plan de pausa, si existe.
  const [searchParams] = useSearchParams();
  const wantsPausa = searchParams.get("categoria") === "pausa";
  const onlyPausa = wantsPausa && planes.some((p) => p.categoria === "pausa");
  // Pidió pausar y hoy no hay un plan de pausa para ofrecer: se explica, no se muestra otra cosa en su lugar.
  const pausaUnavailable = wantsPausa && !loading && !onlyPausa;
  // Un contrato propio que llega para pagarse no es una oferta: no se lista en el catálogo.
  const visiblePlanes = (onlyPausa ? planes.filter((p) => p.categoria === "pausa") : planes).filter((p) => !managedOnlyIds.has(p.id));
  const { applyDiscount, isSecondActivityForNew, discounts, loading: discountsLoading } = useStudentDiscounts(alumnoId, advance?.fechaInicio);


  useEffect(() => {
    if (!alumnoId) {
      navigate("/registro");
      return;
    }

    supabase
      .from("planes")
      .select("*")
      .eq("activo", true)
      .order("precio", { ascending: false })
      .then(async ({ data }) => {
        const { data: ownSubs } = await supabase.from("suscripciones").select("plan_id, estado, cancelada_at").eq("alumno_id", alumnoId);
        const own = {
          everPlanIds: new Set(((ownSubs as any[]) ?? []).map((r) => r.plan_id as string)),
          openPlanIds: openPlanIds(((ownSubs as any[]) ?? []) as any),
        };
        // Oferta al alumno (regla única en portalPagos.ts): pausa siempre; planes de prueba y programas con
        // inscripción cerrada nunca; ocultos solo para renovar. Un contrato propio abierto que llega para
        // pagarse se carga aparte y no se lista. El historial se ve en Mis planes y pagos.
        const allPlans = ((data as any[]) || []) as Plan[];
        const planesData = allPlans.filter((p: any) => isOfferedToStudent(p, own) || isManagedContract(p, own, managedPlanId));
        setManagedOnlyIds(new Set(planesData.filter((p: any) => !isOfferedToStudent(p, own)).map((p) => p.id)));
        const programIds = planesData.filter(p => p.tipo === "programa" && p.max_inscripciones).map(p => p.id);
        if (programIds.length > 0) {
          const { data: counts } = await supabase.rpc("get_program_inscriptions_count", { p_plan_ids: programIds } as any);
          if (counts) {
            const countMap: Record<string, number> = {};
            (counts as any[]).forEach((c) => { countMap[c.plan_id] = Number(c.count) || 0; });
            planesData.forEach(p => { if (countMap[p.id]) p.inscripciones_actuales = countMap[p.id]; });
          }
        }
        setPlanes(planesData);
        setLoading(false);
      });

    if (!isRenewal || !alumnoId) {
      setRenewalContextLoaded(true);
      return;
    }

    let isMounted = true;

    const loadRenewalContext = async () => {
      setRenewalContextLoaded(false);

      const { data: accessSubs } = await supabase
        .from("suscripciones")
        .select("estado, fecha_fin, cancelada_at")
        .eq("alumno_id", alumnoId)
        .in("estado", ["activa", "pendiente_verificacion", "cancelada"])
        .order("fecha_fin", { ascending: false })
        .limit(10);

      const hasCurrentAccess = (accessSubs || []).some((sub: any) => {
        const effectiveStatus = getEffectiveSubStatus({
          estado: sub.estado,
          fecha_fin: sub.fecha_fin,
          cancelada_at: sub.cancelada_at,
        });

        return (
          effectiveStatus === "activa" ||
          effectiveStatus === "pendiente_verificacion" ||
          effectiveStatus === "pago_pendiente"
        );
      });

      if (hasCurrentAccess && !isEarlyRenewal) {
        localStorage.removeItem("alumno_renewal");
        localStorage.removeItem("alumno_from_vacation");
        localStorage.removeItem("upgrade_from_sub_id");
        localStorage.removeItem("upgrade_preselect_plan_id");
        clearEarlyRenewal();
        navigate("/alumno", { replace: true });
        return;
      }

      // Solo nos interesan suscripciones que efectivamente representan un período pagado
      // o cancelado. Las "pendiente" / "pendiente_verificacion" son intentos de pago abandonados
      // y NO deben aparecer como "plan anterior vencido".
      const { data } = await supabase
        .from("suscripciones")
        .select("fecha_fin, plan_id, estado, cancelada_at, planes(nombre)")
        .eq("alumno_id", alumnoId)
        .in("estado", ["activa", "cancelada", "vencida"])
        .order("fecha_fin", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1);

      if (!isMounted) return;

      if (data && data.length > 0) {
        const sub = data[0] as any;
        setPreviousSub({
          planId: sub.plan_id,
          planName: sub.planes?.nombre || "Plan anterior",
          fechaFin: sub.fecha_fin || "",
          canceladaAt: sub.cancelada_at,
          estado: sub.estado,
        });
      } else {
        setPreviousSub(null);
      }

      setRenewalContextLoaded(true);
    };

    void loadRenewalContext();

    return () => {
      isMounted = false;
    };
  }, [alumnoId, navigate, isRenewal]);

  // Revalidación del contexto de renovación anticipada contra la realidad:
  // si la sub de origen ya no es una suscripción vigente del alumno, el contexto
  // quedó stale y lo descartamos (así el checkout vuelve al mes calendario y
  // puede reutilizar la sub pendiente correcta). Si la consulta falla, no tocamos nada.
  useEffect(() => {
    if (!alumnoId || !earlyRenewal) return;
    let cancel = false;
    (async () => {
      const today = businessToday();
      const { data, error: qErr } = await supabase
        .from("suscripciones")
        .select("id")
        .eq("alumno_id", alumnoId)
        .in("estado", ["activa", "pendiente", "pendiente_verificacion", "pago_pendiente", "acceso_pausado"])
        .is("cancelada_at", null)
        .or(`fecha_fin.is.null,fecha_fin.gte.${today}`);
      if (cancel || qErr || !data) return;
      const revalidated = revalidateEarlyRenewalSource(
        earlyRenewal,
        (data as any[]).map((s) => s.id),
      );
      if (!revalidated) setEarlyRenewalCtx(null);
    })();
    return () => {
      cancel = true;
    };
  }, [alumnoId, earlyRenewal]);


  // Cargar plan grupal y pausa activos (para bloquear combinaciones incompatibles)
  useEffect(() => {
    if (!alumnoId) return;
    let cancel = false;
    (async () => {
      const today = businessToday();

      // Auto-purga del REUSE_SUB_KEY: si el id guardado no corresponde a este
      // alumno o ya no está en un estado reutilizable/vigente, lo limpiamos
      // para evitar que arrastre datos sucios entre sesiones o dispositivos.
      const staleReuseId = getReuseSubId();
      if (staleReuseId) {
        const { data: staleSub } = await supabase
          .from("suscripciones")
          .select("id, alumno_id, estado, fecha_fin, cancelada_at")
          .eq("id", staleReuseId)
          .maybeSingle();
        const stillValid =
          staleSub &&
          (staleSub as any).alumno_id === alumnoId &&
          !(staleSub as any).cancelada_at &&
          ["pendiente", "pendiente_verificacion", "pago_pendiente", "acceso_pausado"].includes((staleSub as any).estado) &&
          (!(staleSub as any).fecha_fin || (staleSub as any).fecha_fin >= today);
        if (!stillValid) clearReuseSubId();
      }

      const { data } = await supabase
        .from("suscripciones")
        .select("id, plan_id, fecha_fin, estado, planes(nombre, categoria)")
        .eq("alumno_id", alumnoId)
        .in("estado", ["activa", "pendiente", "pendiente_verificacion", "pago_pendiente", "acceso_pausado"])
        .is("cancelada_at", null)
        .gte("fecha_fin", today);
      if (cancel) return;
      const subs = (data as any[] | null) || [];
      const grupal = subs.find((s) => s.planes?.categoria === "grupal");
      // Sólo bloquea si la pausa está efectivamente ACTIVA (paga y vigente).
      // Una pausa en "pendiente" (sin pagar) no debería impedir contratar otro plan.
      const pausa = subs.find((s) => s.planes?.categoria === "pausa" && s.estado === "activa");
      if (grupal && !upgradeFromSubId) {
        setActiveGrupalPlan({ planId: grupal.plan_id, planName: grupal.planes?.nombre || "Plan grupal", subId: grupal.id, estado: grupal.estado, fechaFin: grupal.fecha_fin ?? null });
      }
      if (pausa) {
        setActivePausaPlan({ planId: pausa.plan_id, planName: pausa.planes?.nombre || "Pausa", fechaFin: pausa.fecha_fin ?? null });
      }
    })();
    return () => { cancel = true; };
  }, [alumnoId, upgradeFromSubId]);



  // Si viene del flujo de upgrade, preseleccionar el plan automáticamente
  useEffect(() => {
    if (!loading && isUpgradeFlow && upgradePreselectPlanId && !selected) {
      const planExists = planes.find((p) => p.id === upgradePreselectPlanId);
      if (planExists) {
        setSelected(upgradePreselectPlanId);
        // Saltar al paso de método de pago directamente
        if (planExists.tipo === "programa" && planExists.cuotas_cantidad && planExists.cuota_valor) {
          setStep("select-modality");
        } else {
          setModality("total");
          setStep("select-method");
        }
      }
    }
  }, [loading, isUpgradeFlow, upgradePreselectPlanId, planes, selected]);

  // Reactivación 1-click desde Pausa: sugerir el último plan grupal.
  // Si viene del flujo "Pagar este plan" (sub pendiente), saltamos directo al paso de medio de pago.
  useEffect(() => {
    if (!loading && vacationPreselectPlanId && !selected && !isUpgradeFlow) {
      const planExists = planes.find((p) => p.id === vacationPreselectPlanId);
      if (planExists) {
        setSelected(vacationPreselectPlanId);
        const skipToMethod = !!advance || localStorage.getItem("alumno_pay_pending_skip") === "1";
        if (skipToMethod) {
          if (planExists.tipo === "programa" && planExists.cuotas_cantidad && planExists.cuota_valor) {
            setStep("select-modality");
          } else {
            setModality("total");
            setStep("select-method");
          }
          localStorage.removeItem("alumno_pay_pending_skip");
        }
      }
      localStorage.removeItem("alumno_preselect_plan_id");
    }
  }, [loading, vacationPreselectPlanId, planes, selected, isUpgradeFlow]);

  const selectedPlan = planes.find((p) => p.id === selected);
  const isSecondary = isSecondActivityForNew(selectedPlan?.categoria);
  const computedDiscount = selectedPlan
    ? applyDiscount(
        selectedPlan.tipo === "programa" && selectedPlan.precio_promocional
          ? selectedPlan.precio_promocional
          : selectedPlan.precio,
        "planes",
        isSecondary
      )
    : null;

  const selectedDiscount = pendingQuote
    ? { original: pendingQuote.precio_base, final: pendingQuote.precio_final,
        discount: discounts.find(d => d.id === pendingQuote.descuento_id) ?? null }
    : computedDiscount;
  const advanceMatches = !advance || (advance.alumnoId === alumnoId && advance.planId === selected &&
    (advance.subId ? pendingQuote?.id === advance.subId : earlyRenewal?.subId === advance.sourceSubId &&
      earlyRenewal?.fechaInicio === advance.fechaInicio && earlyRenewal?.fechaFin === advance.fechaFin));
  const paymentReady = checkoutReady && !discountsLoading && advanceMatches;

  // Does selected plan support cuotas?
  // Las cuotas del plan son sin descuento: con beca o descuento no se ofrecen sin ajustar.
  const hasCuotas = !!selectedDiscount && offersInstallments(selectedPlan, { base: selectedDiscount.original, final: selectedDiscount.final });
  useEffect(() => {
    if (step === "select-modality" && selectedPlan && selectedDiscount && !discountsLoading && !hasCuotas) {
      setModality("total");
      setStep("select-method");
    }
  }, [step, selectedPlan, selectedDiscount, discountsLoading, hasCuotas]);

  // Compute step number for progress indicator
  const getStepNumber = (): number => {
    switch (step) {
      case "select-plan": return 1;
      case "select-period": return 1;
      case "select-modality": return 2;
      case "select-method": return hasCuotas ? 3 : 2;
      case "confirm": return hasCuotas ? 4 : 3;
      case "card-form": return hasCuotas ? 4 : 3;
      case "processing": return hasCuotas ? 4 : 3;
      default: return 1;
    }
  };

  const stepLabels = hasCuotas
    ? ["Plan", "Modalidad", "Medio", "Confirmar"]
    : ["Plan", "Medio de pago", "Confirmar"];

  const totalSteps = stepLabels.length;

  const cancelPausedSubs = async () => {
    if (isFromVacation && alumnoId) {
      await supabase
        .from("suscripciones")
        .update({ estado: "cancelada", cancelada_motivo: "Reactivación desde vacaciones" } as any)
        .eq("alumno_id", alumnoId)
        .eq("estado", "pausa");
    }
  };

  /**
   * Termina la pausa vigente del alumno y lo deja listo para contratar otro plan,
   * sin depender de que administración conteste un WhatsApp.
   */
  const handleEndPausaNow = async () => {
    if (!alumnoId) return;
    setEndingPausa(true);
    setError(null);
    try {
      const today = businessToday();
      const { data: pausas } = await supabase
        .from("suscripciones")
        .select("id, planes!inner(categoria)")
        .eq("alumno_id", alumnoId)
        .eq("planes.categoria", "pausa")
        .in("estado", ["activa", "pendiente", "pendiente_verificacion", "pago_pendiente", "acceso_pausado"])
        .is("cancelada_at", null);

      for (const p of ((pausas as any[]) || [])) {
        await supabase
          .from("suscripciones")
          .update({
            estado: "cancelada",
            cancelada_at: new Date().toISOString(),
            cancelada_motivo: "Pausa finalizada por el alumno para contratar un plan",
            fecha_fin: today,
            auto_renovacion: false,
          } as any)
          .eq("id", p.id);
      }

      setActivePausaPlan(null);
      setPausaBlocked(false);
      setError(null);
    } catch (e) {
      console.error("[handleEndPausaNow] failed", e);
      setError("No pudimos terminar la pausa. Probá de nuevo o escribinos a administración.");
    } finally {
      setEndingPausa(false);
    }
  };

  // Fecha en la que arrancaría el plan nuevo si el alumno espera a que termine la pausa.
  const pausaNextStart = (() => {
    const fin = activePausaPlan?.fechaFin;
    if (!fin) return null;
    const [y, m, d] = fin.split("-").map(Number);
    const start = new Date(y, m - 1, d + 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    const fmt = (dt: Date) =>
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    return { fechaInicio: fmt(start), fechaFin: fmt(end) };
  })();

  // Período que el alumno está comprando (fuente de verdad para mostrar y para
  // crear la obligación). No depende del día en que se procesa el pago.
  // Si hubo elección explícita de reingreso, esa elección manda.
  const inferredPeriod = resolvePurchasePeriod({
    earlyRenewalPeriod: earlyRenewal
      ? { fechaInicio: earlyRenewal.fechaInicio, fechaFin: earlyRenewal.fechaFin }
      : null,
    coveredUntil: previousSub?.fechaFin ?? null,
  });
  const purchasePeriod = pendingQuote
    ? { fechaInicio: pendingQuote.fecha_inicio, fechaFin: pendingQuote.fecha_fin ?? endOfCalendarMonth(pendingQuote.fecha_inicio) }
    : effectivePurchasePeriod(inferredPeriod, chosenPeriod);



  const handleScheduleAfterPausa = () => {
    setScheduleAfterPausa(true);
    setPausaBlocked(false);
    setError(null);
  };

  const handleSelectPlan = (planId: string) => {
    const plan = planes.find(p => p.id === planId);
    setCardBlock(null);
    if (activePausaPlan && plan?.categoria !== "pausa" && !isFromVacation && !scheduleAfterPausa) {
      setSelected(null);
      setPausaBlocked(true);
      setError(
        `Tu cuenta está en pausa (${activePausaPlan.planName}). Elegí si querés terminar la pausa ahora o arrancar este plan cuando termine.`
      );
      return;
    }



    // Grupal: nunca dos del mismo período; cuota pendiente se conserva y se ofrece el mes siguiente.
    const block = resolveGrupalBlock({
      planId, categoria: plan?.categoria, active: activeGrupalPlan,
      isEarlyRenewal, isUpgradeFlow, hasReuseSub: !!getReuseSubId(),
    });
    if (block && activeGrupalPlan) {
      setSelected(null);
      setCardBlock({ planId, offerNextPeriod: block.offerNextPeriod });
      setError(
        block.kind === "other_grupal"
          ? `Ya tenés un plan grupal activo (${activeGrupalPlan.planName}). Solo podés tener un plan grupal a la vez. Si querés cambiarlo, cancelá el actual o esperá a que finalice el período.`
          : block.offerNextPeriod
            ? `Tu cuota de ${activeGrupalPlan.planName} de este mes sigue pendiente y se conserva como está. Podés pagarla desde "Mis planes y pagos" o elegir el mes siguiente.`
            : `Ya tenés ${activeGrupalPlan.planName} activo para este período. No hace falta que lo pagues de nuevo. Si querés renovarlo antes de tiempo, hacelo desde "Mis pagos".`
      );
      return;
    }
    // Pausa: abrir diálogo de confirmación con fecha de regreso
    if (plan?.categoria === "pausa") {
      setPausaDialogPlanId(planId);
      setError(null);
      return;
    }
    setSelected(planId);
    setModality(null);
    setPaymentMethod(null);
    setPausaFechaRegreso(null);
    setError(null);
  };

  /** Elección explícita del mes siguiente: no toca ni duplica la cuota pendiente. */
  const handleChooseNextPeriod = (planId: string) => {
    if (!activeGrupalPlan?.subId || !activeGrupalPlan.fechaFin) return;
    setEarlyRenewal({ subId: activeGrupalPlan.subId, planId, fechaFin: activeGrupalPlan.fechaFin, autoRenovacion: false });
    setEarlyRenewalCtx(getEarlyRenewal());
    setCardBlock(null);
    setError(null);
    setSelected(planId);
    setModality(null);
    setPaymentMethod(null);
  };

  const handleConfirmPausa = (data: { fechaRegreso: string; tipo: "lesion" | "vacaciones"; motivo: string }) => {
    if (!pausaDialogPlanId) return;
    setPausaFechaRegreso(data.fechaRegreso);
    setPausaTipo(data.tipo);
    setPausaMotivo(data.motivo);
    setSelected(pausaDialogPlanId);
    setModality("total");
    setPaymentMethod(null);
    setPausaDialogPlanId(null);
    setStep("select-method");
  };

  const goAfterPeriod = () => {
    const plan = planes.find((p) => p.id === selected);
    if (plan?.tipo === "programa" && plan.cuotas_cantidad && plan.cuota_valor) {
      setStep("select-modality");
    } else {
      setModality("total");
      setStep("select-method");
    }
  };

  const handleContinueFromPlan = () => {
    if (!selected) return;
    const plan = planes.find(p => p.id === selected);
    // Reingreso: antes de cualquier checkout, el alumno elige qué mensualidad paga.
    if (
      needsPeriodChoice({
        context: reingresoCtx,
        chosen: chosenPeriod,
        isUpgrade: isUpgradeFlow,
        isPausa: plan?.categoria === "pausa",
        isEarlyRenewal,
        scheduleAfterPausa,
      })
    ) {
      setStep("select-period");
      return;
    }
    goAfterPeriod();
  };

  /** Guarda la elección en backend (no en localStorage) y sigue al checkout. */
  const handleSelectReingresoPeriod = async (option: ReingresoOption) => {
    setChosenPeriod(option);
    setError(null);
    try {
      const { data } = await supabase.rpc("registrar_seleccion_reingreso" as any, {
        p_alumno_id: alumnoId,
        p_plan_id: selected,
        p_fecha_inicio: option.fechaInicio,
        p_fecha_fin: option.fechaFin,
        p_origen: "alumno",
        p_suscripcion_id: option.suscripcionId,
        p_motivo: reingresoCtx?.motivo ?? null,
      });
      if (typeof data === "string") setReingresoSeleccionId(data);
    } catch (e) {
      console.warn("[reingreso] no se pudo registrar la selección", e);
    }
    // Si ya existe una obligación para ese período, la reutilizamos (nunca duplicamos).
    const existing = existingSubForPeriod(reingresoCtx, option);
    if (existing?.suscripcionId) setReuseSubId(existing.suscripcionId);
    goAfterPeriod();
  };



  const handleExitPlans = () => {
    if (advance) {
      if (advance.subId && advance.subId === getReuseSubId()) clearReuseSubId();
      if (advance.sourceSubId && advance.sourceSubId === getEarlyRenewal()?.subId) {
        clearEarlyRenewal();
        localStorage.removeItem("alumno_renewal");
      }
    }
    const returnTo = new URLSearchParams(window.location.search).get("returnTo");
    if (returnTo?.startsWith("/")) {
      navigate(returnTo);
      return;
    }

    if (window.history.state?.idx > 0) {
      navigate(-1);
      return;
    }

    navigate(alumnoId ? "/alumno/pagos" : "/");
  };


  const handleSelectModality = (mod: "total" | "cuotas") => {
    setModality(mod);
    setStep("select-method");
  };

  const handleSelectMethod = (method: PaymentMethod, otherDetail?: string) => {
    setPaymentMethod(method);
    setOtherMethodDetail(otherDetail ?? null);
    setError(null);
    setStep("confirm");
  };

  const handleConfirm = async () => {
    if (!selected || !alumnoId || !paymentMethod || !paymentReady || processing || checking.current) return;
    checking.current = true;
    try {
      if (advance) {
        setProcessing(true);
        setError(null);
        let valid = false;
        try {
          valid = !!selectedDiscount && !upgradeFromSubId && !isFromVacation && !scheduleAfterPausa &&
            await recheckAdvance(advance, alumnoId, selected, purchasePeriod, selectedDiscount.final);
        } catch {
          valid = false;
        } finally {
          setProcessing(false);
        }
        if (!valid || getReuseSubId() !== advance.subId || localStorage.getItem("registro_alumno_id") !== alumnoId ||
            (!advance.subId && getEarlyRenewal()?.subId !== advance.sourceSubId)) {
          setError(ADVANCE_CHANGED);
          return;
        }
      }
      if (paymentMethod === "mercadopago") {
        await handleMercadoPago();
      } else if (paymentMethod === "card") {
        setStep("card-form");
      } else {
        setStep("processing");
      }
    } finally {
      checking.current = false;
    }
  };

  const handleMercadoPago = async () => {
    if (!selected || !alumnoId || !paymentReady) return;
    setProcessing(true);
    setError(null);

    try {
      const plan = planes.find((p) => p.id === selected);
      if (!plan) {
        setError("No pudimos encontrar el plan seleccionado. Recargá la página e intentá de nuevo.");
        setProcessing(false);
        return;
      }

      try {
        await cancelPausedSubs();
      } catch (e) {
        console.error("[handleMercadoPago] cancelPausedSubs failed", e);
      }

      // Limpieza previa: si el alumno tiene subs "activas" cuya fecha_fin ya
      // pasó (cron aún no corrió), las marcamos vencidas para que el trigger
      // de duplicado no bloquee al insertar la sub del período nuevo.
      if (!advance) await expireStaleSubs(alumnoId, plan.id);

      const disc = selectedDiscount;
      let fechaInicio: string;
      let fechaFin: string;
      const isPausaPlan = plan.categoria === "pausa";
      // Sólo es "renovación anticipada" si apunta a un período FUTURO. Si el
      // contexto quedó apuntando al mes en curso, lo tratamos como pago normal
      // del período actual para poder reutilizar la sub pendiente correcta.
      const earlyRenewalIsFuture =
        !!earlyRenewal && earlyRenewal.fechaInicio > calendarMonthPeriod().fechaInicio;

      if (pendingQuote) {
        fechaInicio = purchasePeriod.fechaInicio;
        fechaFin = purchasePeriod.fechaFin;
      } else if (isPausaPlan) {
        // La pausa SIEMPRE arranca hoy: nunca hereda fechas de una renovación
        // anticipada ("próximo período"), porque suspende el acceso actual.
        fechaInicio = businessToday();
        fechaFin = pausaFechaRegreso || endOfCalendarMonth(fechaInicio);
      } else if (earlyRenewalIsFuture && earlyRenewal) {
        fechaInicio = earlyRenewal.fechaInicio;
        fechaFin = earlyRenewal.fechaFin;
        if (earlyRenewal.autoRenovacion && earlyRenewal.subId) {
          await supabase
            .from("suscripciones")
            .update({ auto_renovacion: false } as any)
            .eq("id", earlyRenewal.subId);
        }

      } else if (chosenPeriod) {
        // Reingreso: el alumno eligió explícitamente la mensualidad que paga.
        fechaInicio = chosenPeriod.fechaInicio;
        fechaFin = chosenPeriod.fechaFin;
      } else if (scheduleAfterPausa && pausaNextStart && plan.categoria !== "pausa") {
        // Renovación con cambio de plan estando en pausa: el plan nuevo arranca
        // el día siguiente al fin de la pausa (no se corta la pausa vigente).
        fechaInicio = pausaNextStart.fechaInicio;
        fechaFin = pausaNextStart.fechaFin;
      } else {
        // El período es el que el alumno está COMPRANDO, no el mes en el que
        // toca el botón: si paga el último día del mes (o ya tiene el mes en
        // curso cubierto), la mensualidad corresponde al mes siguiente.
        const period = resolvePurchasePeriod({
          earlyRenewalPeriod: earlyRenewal
            ? { fechaInicio: earlyRenewal.fechaInicio, fechaFin: earlyRenewal.fechaFin }
            : null,
          coveredUntil: previousSub?.fechaFin ?? null,
        });
        fechaInicio = period.fechaInicio;
        fechaFin = period.fechaFin;
      }


      const upgradeMarker = isUpgradeFlow && upgradeFromSubId ? `UPGRADE_FROM:${upgradeFromSubId}` : null;
      const earlyMarker =
        earlyRenewal && earlyRenewalIsFuture && !isPausaPlan
          ? `EARLY_RENEWAL_FROM:${earlyRenewal.subId}`
          : null;
      const pausaMarker = plan.categoria === "pausa" && pausaTipo
        ? `PAUSA_TIPO:${pausaTipo}${pausaMotivo ? ` PAUSA_MOTIVO:${pausaMotivo.replace(/\|/g, "/").slice(0, 280)}` : ""}`
        : null;
      const afterPausaMarker = scheduleAfterPausa && pausaNextStart && plan.categoria !== "pausa"
        ? `INICIA_AL_FIN_DE_PAUSA:${pausaNextStart.fechaInicio}`
        : null;
      const notasMarker = [upgradeMarker, earlyMarker, pausaMarker, afterPausaMarker].filter(Boolean).join(" | ") || null;

      let subId: string | null = null;
      const reused = !earlyMarker && !isUpgradeFlow && !afterPausaMarker

        ? await tryReuseExistingSubscription(alumnoId, plan.id, {
            estado: "pendiente",
            fecha_inicio: fechaInicio,
            descuento_id: disc?.discount?.id ?? null,
            precio_base: disc?.original ?? plan.precio,
            precio_final: disc?.final ?? plan.precio,
          })
        : null;

      if (advance?.subId && reused?.id !== advance.subId) throw new Error(ADVANCE_CHANGED);
      if (reused) {
        subId = reused.id;
      } else {
        const { data: sub, error: subError } = await supabase
          .from("suscripciones")
          .insert({
            alumno_id: alumnoId,
            plan_id: plan.id,
            estado: "pendiente",
            descuento_id: disc?.discount?.id ?? null,
            precio_base: disc?.original ?? plan.precio,
            precio_final: disc?.final ?? plan.precio,
            fecha_inicio: fechaInicio,
            fecha_fin: fechaFin,
            notas: notasMarker,
          } as any)
          .select("id")
          .single();

        if (subError) {
          const msg = (subError as any)?.message || "";
          if (advance && ((subError as any)?.code === "23505" || msg.includes("DUPLICATE"))) {
            setError(ADVANCE_CHANGED);
            setProcessing(false);
            return;
          }
          console.error("[handleMercadoPago] subscription insert failed", subError);
          if (msg.includes("PAUSA_BLOCKED_BY_ACTIVE_SUB")) {
            setError("No podés activar la pausa porque tenés un plan deportivo vigente que debe cancelarse primero. Contactá administración.");
          } else if (msg.includes("BLOCKED_BY_ACTIVE_PAUSA")) {
            setPausaBlocked(true);
            setError("Tu cuenta está en pausa. Podés terminarla ahora mismo y seguir con este plan.");
          } else if (msg.includes("PAUSA_TOO_LONG")) {
            setError("La pausa no puede durar más de 2 meses.");
          } else if (msg.includes("DUPLICATE_GRUPAL_CATEGORY")) {
            // Diferenciar: ¿es el MISMO plan que ya tiene activo/pagado?
            const today = businessToday();
            const { data: sameActive } = await supabase
              .from("suscripciones")
              .select("id, fecha_fin, estado, planes(nombre)")
              .eq("alumno_id", alumnoId)
              .eq("plan_id", plan.id)
              .in("estado", ["activa", "pendiente", "pendiente_verificacion", "pago_pendiente"])
              .is("cancelada_at", null)
              .or(`fecha_fin.is.null,fecha_fin.gte.${today}`)
              .order("fecha_fin", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (sameActive) {
              const finTxt = sameActive.fecha_fin
                ? new Date(sameActive.fecha_fin + "T00:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })
                : "el fin del período";
              setError(
                `Ya tenés este plan activo hasta el ${finTxt}. No hace falta que lo pagues de nuevo. Cuando termine el período vas a poder renovarlo.`
              );
            } else {
              setError("Ya tenés un plan grupal activo. Solo podés tener un plan grupal a la vez. Si creés que es un error, escribinos por WhatsApp a administración y lo resolvemos.");
            }
          } else if (msg.includes("DUPLICATE_ACTIVE_SUB")) {
            setError("Ya tenés este mismo plan activo para este período. Si querés renovarlo antes de tiempo o creés que es un error, contactá a administración.");
          } else if (/row-level security|permission denied/i.test(msg)) {
            setError("Tu sesión no está vinculada a tu ficha de alumno. Cerrá sesión y volvé a entrar con el mismo email; si sigue fallando, escribinos a administración.");
          } else if (/No autorizado para modificar campos restringidos/i.test(msg)) {
            setError("Hubo un problema al cerrar tu período anterior. Recargá la página e intentá de nuevo; si sigue fallando, escribinos a administración.");
          } else {
            setError(`No pudimos crear el pago. Recargá la página e intentá de nuevo; si sigue fallando, escribinos a administración.${msg ? ` (detalle: ${msg.slice(0, 140)})` : ""}`);
          }

          setProcessing(false);
          return;
        }
        subId = sub.id;
      }

      // Cerrar subs pendientes huérfanas de otros planes (evita "sub fantasma")
      if (subId && !advance) await closeOrphanPendingSubs(alumnoId, plan.id, subId);
      if (reused) setReuseSubId(reused.id); // Keep the obligation selected until the payment completes.

      // Reingreso: dejamos asentada la obligación generada por la elección explícita.
      if (subId && reingresoSeleccionId) {
        await supabase
          .rpc("completar_seleccion_reingreso" as any, {
            p_id: reingresoSeleccionId,
            p_suscripcion_id: subId,
          })
          .then(undefined, () => undefined);
      }




      const session = (await supabase.auth.getSession()).data.session;
      const functionUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-mp-preference`;
      const response = await fetch(functionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${session?.access_token ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({
          plan_id: plan.id,
          alumno_id: alumnoId,
          suscripcion_id: subId,
          expected_amount: selectedDiscount?.final ?? plan.precio,
        }),
      });

      const mpData = await response.json().catch(() => null);

      if (!response.ok || !mpData?.init_point) {
        console.error("[handleMercadoPago] MP preference error", response.status, mpData);
        setError(mpData?.error || `Error al crear la preferencia de pago (${response.status}). Intentá nuevamente.`);
        setProcessing(false);
        return;
      }

      window.location.href = mpData.init_point;
    } catch (e) {
      console.error("[handleMercadoPago] unexpected error", e);
      setError(e instanceof Error ? e.message : "Error inesperado al conectar con Mercado Pago. Recargá y probá de nuevo.");
      setProcessing(false);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "—";
    const [y, m, d] = dateStr.split("-");
    return `${d}/${m}/${y}`;
  };

  const handleNotifyAdmin = async () => {
    if (!alumnoId) return;
    setNotifyProcessing(true);
    setError(null);
    try {
      const functionUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/notify-cash-payment`;
      const response = await fetch(functionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          alumno_id: alumnoId,
          // La elección explícita del alumno gana sobre el plan histórico.
          plan_id: selectedPlan?.id ?? previousSub?.planId ?? null,
          plan_explicito: !!selectedPlan,
          fecha_inicio: purchasePeriod.fechaInicio,
          fecha_fin: purchasePeriod.fechaFin,
          payment_type: "plataforma_externa",
          tipo: "pago_externo",
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "No pudimos registrar el pago informado.");
      }

      setNotifyDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos registrar el pago informado.");
    } finally {
      setNotifyProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <Button variant="ghost" size="sm" onClick={handleExitPlans} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Volver
          </Button>
        </div>
        <div className="min-h-[70vh] flex items-center justify-center">
          <div className="animate-pulse text-muted-foreground">Cargando planes...</div>
        </div>
      </div>
    );
  }

  // Notify admin done screen
  if (notifyDone) {
    return (
      <div className="min-h-screen bg-background px-4 py-8 flex items-center justify-center">
        <div className="max-w-md text-center space-y-6 animate-fade-in">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-primary/10 mx-auto">
            <CheckCircle className="w-10 h-10 text-primary" />
          </div>
          <h2 className="text-xl font-heading font-bold uppercase tracking-wider text-foreground">
            ¡Listo, recibimos tu aviso!
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Administración lo va a revisar y te avisamos cuando esté confirmado.
          </p>
          <Button variant="gold" size="lg" className="w-full" onClick={() => navigate("/")}>
            Volver al inicio
          </Button>
        </div>
      </div>
    );
  }

  // Card form step
  if (step === "card-form" && selectedPlan && alumnoId) {
    return (
      <div className="min-h-screen bg-background px-4 py-8">
        <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
          <div className="text-center">
            <img src={logo} alt="Ciclismo Reybaud" className="w-16 h-16 mx-auto mb-4" />
          </div>
          <CheckoutProgress currentStep={getStepNumber()} totalSteps={totalSteps} labels={stepLabels} />
          <CardPaymentForm
            planId={selectedPlan.id}
            planName={selectedPlan.nombre}
            planPrice={selectedDiscount?.final ?? selectedPlan.precio}
            precioBase={selectedDiscount?.original ?? selectedPlan.precio}
            descuentoId={selectedDiscount?.discount?.id ?? null}
            descuentoNombre={selectedDiscount?.discount?.nombre ?? null}
            descuentoValor={selectedDiscount?.discount?.valor ?? null}
            descuentoTipo={selectedDiscount?.discount?.tipo ?? null}
            moneda={selectedPlan.moneda || "ARS"}
            alumnoId={alumnoId}
            periodo={purchasePeriod}
            allowAutoRenewal={!advance && selectedPlan.frecuencia === "mensual" && (selectedPlan as any).permite_auto_cobro === true}
            onBack={() => setStep("confirm")}
          />
        </div>
      </div>
    );
  }

  // Manual payment processing (any non-gateway method declared by student)
  const isManualMethod =
    paymentMethod === "efectivo" ||
    paymentMethod === "transferencia" ||
    paymentMethod === "mp_externo" ||
    paymentMethod === "otro";

  if (step === "processing" && selectedPlan && alumnoId && paymentMethod && isManualMethod) {
    return (
      <div className="min-h-screen bg-background px-4 py-8 flex items-center justify-center">
        <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
          <div className="text-center">
            <img src={logo} alt="Ciclismo Reybaud" className="w-16 h-16 mx-auto mb-4" />
          </div>
          <ManualPaymentConfirm
            planId={selectedPlan.id}
            planName={selectedPlan.nombre}
            alumnoId={alumnoId}
            precioBase={selectedDiscount?.original ?? selectedPlan.precio}
            precioFinal={selectedDiscount?.final ?? selectedPlan.precio}
            descuentoId={selectedDiscount?.discount?.id ?? null}
            moneda={selectedPlan.moneda || "ARS"}
            metodoPago={paymentMethod as "efectivo" | "transferencia" | "mp_externo" | "otro"}
            otherDetail={otherMethodDetail}
            upgradeFromSubId={isUpgradeFlow ? upgradeFromSubId : null}
            overrideFechaFin={selectedPlan.categoria === "pausa" ? pausaFechaRegreso : null}
            periodo={selectedPlan.categoria === "pausa" && !advance?.subId ? null : purchasePeriod}
            periodoExplicito={!!advance || !!chosenPeriod}
            onProcessing={setProcessing}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="max-w-4xl mx-auto space-y-8 animate-fade-in">
        <div className="flex justify-start">
          <Button variant="ghost" size="sm" onClick={handleExitPlans} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Volver
          </Button>
        </div>

        {/* Logo */}
        <div className="text-center">
          <img src={logo} alt="Ciclismo Reybaud" className="w-20 h-20 mx-auto mb-2" />
        </div>

        {/* Progress indicator */}
        {step !== "select-plan" && (
          <CheckoutProgress currentStep={getStepNumber()} totalSteps={totalSteps} labels={stepLabels} />
        )}

        {/* Early-renewal banner */}
        {step === "select-plan" && isEarlyRenewal && earlyRenewal && (
          <div className="max-w-lg mx-auto rounded-lg border border-primary/30 bg-primary/5 p-5 space-y-3">
            <div className="flex items-start gap-3">
              <span className="text-2xl shrink-0 mt-0.5">🔄</span>
              <div className="space-y-1">
                <h2 className="text-lg font-heading font-bold uppercase tracking-wider text-foreground">
                  Renovación anticipada
                </h2>
                <p className="text-sm text-muted-foreground">
                  Tu plan actual sigue vigente. El próximo período arranca el{" "}
                  <strong className="text-foreground">{formatLocalDate(earlyRenewal.fechaInicio)}</strong> y va
                  hasta el <strong className="text-foreground">{formatLocalDate(earlyRenewal.fechaFin)}</strong>.
                  Podés mantener el mismo plan o cambiarlo.
                </p>
                {earlyRenewal.autoRenovacion && (
                  <p className="text-xs text-amber-500 mt-2">
                    ⚠️ Vas a desactivar la renovación automática del plan vigente para evitar un doble cobro.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Vacation reactivation banner */}
        {step === "select-plan" && isRenewal && isFromVacation && (
          <div className="max-w-lg mx-auto rounded-lg border border-amber-500/30 bg-amber-500/5 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <span className="text-2xl shrink-0 mt-0.5">🏖️</span>
              <div className="space-y-1">
                <h2 className="text-lg font-heading font-bold uppercase tracking-wider text-foreground">
                  ¡Bienvenido de vuelta!
                </h2>
                <p className="text-sm text-muted-foreground">
                  Tu membresía estaba en pausa. Elegí un plan para reactivar tu cuenta y volver a entrenar.
                </p>
              </div>
            </div>
            {previousSub && (
              <div className="rounded-md bg-secondary/50 p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Plan anterior</span>
                  <span className="font-medium text-foreground">{previousSub.planName}</span>
                </div>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button variant="gold" size="lg" className="flex-1" onClick={() => document.getElementById("planes-grid")?.scrollIntoView({ behavior: "smooth" })}>
                Elegir plan
              </Button>
              <Button variant="gold-outline" size="lg" className="flex-1" onClick={handleNotifyAdmin} disabled={notifyProcessing}>
                <MessageSquare className="w-4 h-4" />
                {notifyProcessing ? "Enviando..." : "Contactar administración"}
              </Button>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-muted-foreground hover:text-foreground"
              onClick={async () => {
                localStorage.removeItem("registro_alumno_id");
                localStorage.removeItem("alumno_renewal");
                localStorage.removeItem("alumno_from_vacation");
            localStorage.removeItem("upgrade_from_sub_id");
            localStorage.removeItem("upgrade_preselect_plan_id");
                await supabase.auth.signOut();
                navigate("/");
              }}
            >
              <LogOut className="w-4 h-4 mr-1.5" />
              Cerrar sesión
            </Button>
          </div>
        )}

        {/* Renewal banner (non-vacation) */}
        {step === "select-plan" && isRenewal && !isFromVacation && !isEarlyRenewal && renewalContextLoaded && (() => {
          const wasCancelled = !!previousSub?.canceladaAt;
          const finStr = previousSub?.fechaFin?.substring(0, 10);
          let finIsFuture = false;
          if (finStr) {
            const [y, m, d] = finStr.split("-").map(Number);
            const fin = new Date(y, m - 1, d, 23, 59, 59);
            const today = new Date(); today.setHours(0, 0, 0, 0);
            finIsFuture = today <= fin;
          }
          // Tres escenarios:
          // 1. Cancelada con fecha futura → "Plan cancelado, vigente hasta..."
          // 2. Cancelada con fecha pasada → "Plan cancelado el..."
          // 3. Sin cancelar (vencido por falta de pago) → "Plan vencido"
          const isCancelledActive = wasCancelled && finIsFuture;
          const isCancelledExpired = wasCancelled && !finIsFuture;

          const heading = isCancelledActive
            ? "Tu plan está cancelado"
            : isCancelledExpired
              ? "Tu plan fue cancelado"
              : "Tu plan está vencido";
          const subtext = isCancelledActive
            ? "Cancelaste tu suscripción pero seguís con acceso hasta la fecha de fin del período. Si querés volver a entrenar después de esa fecha, contratá un plan nuevo."
            : isCancelledExpired
              ? "Tu plan fue cancelado y ya no tenés acceso. Para volver a entrenar, contratá un plan nuevo."
              : "Para continuar usando la app y acceder a tus entrenamientos, necesitás renovar tu plan.";

          return (
          <div className="max-w-lg mx-auto rounded-lg border border-destructive/30 bg-destructive/5 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-destructive shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-lg font-heading font-bold uppercase tracking-wider text-foreground">
                  {heading}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {subtext}
                </p>
              </div>
            </div>
            {previousSub && (
              <div className="rounded-md bg-secondary/50 p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Plan anterior</span>
                  <span className="font-medium text-foreground">{previousSub.planName}</span>
                </div>
                {isCancelledActive ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Acceso hasta</span>
                    <span className="font-medium text-foreground">{formatDate(previousSub.fechaFin)}</span>
                  </div>
                ) : isCancelledExpired ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Cancelado el</span>
                    <span className="font-medium text-destructive">{formatDate(previousSub.canceladaAt!)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Venció el</span>
                    <span className="font-medium text-destructive">{formatDate(previousSub.fechaFin)}</span>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button variant="gold" size="lg" className="flex-1" onClick={() => {
                if (isCancelledActive) {
                  // Tiene acceso vigente: lo mandamos al dashboard
                  navigate("/alumno");
                } else {
                  document.getElementById("planes-grid")?.scrollIntoView({ behavior: "smooth" });
                }
              }}>
                {isCancelledActive ? "Volver a mi cuenta" : isCancelledExpired ? "Contratar plan" : "Renovar plan"}
              </Button>
              {!isCancelledActive && (
                <Button variant="gold-outline" size="lg" className="flex-1" onClick={handleNotifyAdmin} disabled={notifyProcessing}>
                  <MessageSquare className="w-4 h-4" />
                  {notifyProcessing ? "Enviando..." : "Ya hice el pago"}
                </Button>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-muted-foreground hover:text-foreground"
              onClick={async () => {
                localStorage.removeItem("registro_alumno_id");
                localStorage.removeItem("alumno_renewal");
                localStorage.removeItem("alumno_from_vacation");
            localStorage.removeItem("upgrade_from_sub_id");
            localStorage.removeItem("upgrade_preselect_plan_id");
                await supabase.auth.signOut();
                navigate("/");
              }}
            >
              <LogOut className="w-4 h-4 mr-1.5" />
              Cerrar sesión
            </Button>
          </div>
          );
        })()}

        {/* STEP 1: Select Plan */}
        {step === "select-plan" && (
          <>
            <div className="text-center space-y-3" id="planes-grid">
              <h1 className="text-3xl font-heading font-bold uppercase tracking-wider text-foreground">
                {onlyPausa ? "Pausar tu plan" : isRenewal ? "Elegí tu nuevo plan" : "Elegí tu plan"}
              </h1>
              <p className="text-muted-foreground text-sm max-w-md mx-auto">
                {onlyPausa
                  ? "La pausa se toma con el plan reducido, por hasta 2 meses. No se aplica nada hasta que confirmes: antes vas a ver qué planes se cancelan, la fecha de regreso y el importe."
                  : "Seleccioná el plan que mejor se adapte a tus objetivos"}
              </p>
              {onlyPausa && (
                <Button variant="ghost" size="sm" onClick={() => navigate("/planes?returnTo=/alumno/pagos")}>Ver todos los planes</Button>
              )}
              {pausaUnavailable && (
                <div role="status" className="max-w-md mx-auto rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-4 space-y-2 text-left">
                  <p className="text-sm font-semibold text-foreground">Hoy no hay una pausa disponible para elegir acá</p>
                  <p className="text-sm text-muted-foreground">No se aplicó ningún cambio en tu plan. Escribinos y vemos tu pausa con administración.</p>
                  <Button variant="outline" size="sm" asChild>
                    <a href={INSTITUTIONAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>
                  </Button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {visiblePlanes.map((plan) => {
                const unit = catalogPriceUnit(plan as any);
                const isSelected = selected === plan.id;
                const basePrice = plan.tipo === "programa" && plan.precio_promocional ? plan.precio_promocional : plan.precio;
                const disc = applyDiscount(basePrice, "planes", isSecondActivityForNew(plan.categoria));
                const hasPromo = plan.tipo === "programa" && plan.precio_promocional;
                const hasStudentDiscount = disc.discount !== null;

                return (
                  <div key={plan.id} className="contents">
                  <button
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`relative text-left rounded-lg p-6 transition-all duration-200 ${
                      isSelected ? "ring-2 ring-primary card-glow" : "hover:ring-1 hover:ring-border"
                    } glass-card`}
                  >
                    <div className="space-y-4">
                      <div>
                        <h3 className="text-lg font-heading font-semibold uppercase tracking-wider text-foreground">{plan.nombre}</h3>
                        <p className="text-xs text-muted-foreground mt-1">
                          {plan.tipo === "programa" ? "Programa" : frecuenciaLabels[plan.frecuencia] || plan.frecuencia}
                        </p>
                      </div>
                      <div>
                        {hasPromo && (
                          <span className="text-sm text-muted-foreground line-through">{formatPrice(plan.precio, plan.moneda)}</span>
                        )}
                        {hasStudentDiscount && !hasPromo && (
                          <span className="text-sm text-muted-foreground line-through">{formatPrice(plan.precio, plan.moneda)}</span>
                        )}
                        {hasStudentDiscount && hasPromo && (
                          <>
                            <br />
                            <span className="text-sm text-muted-foreground line-through">{formatPrice(plan.precio_promocional!, plan.moneda)}</span>
                          </>
                        )}
                        <br />
                        <span className="text-3xl font-heading font-bold gold-text-gradient">{formatPrice(disc.final, plan.moneda)}</span>
                        {unit && <span className="text-muted-foreground text-sm"> {unit}</span>}
                        {hasStudentDiscount && (
                          <p className="text-xs text-emerald-400 mt-1">{disc.discount!.nombre} (-{disc.discount!.valor}%)</p>
                        )}
                      </div>
                      {(() => {
                        const note = installmentNote(plan, { base: basePrice, final: disc.final });
                        if (!note) return null;
                        return (
                          <p className="text-sm text-muted-foreground">
                            {note.kind === "cuotas" && <>o {note.cantidad} cuotas de {formatPrice(note.valor, plan.moneda)}</>}
                            {note.kind === "bonificado" && "Bonificado al 100 %: no tenés nada que pagar."}
                            {note.kind === "coordinar" && "Con tu descuento se paga el total. Si preferís cuotas, coordinalo por WhatsApp."}
                          </p>
                        );
                      })()}
                      {plan.categoria === "pausa" && (() => {
                        const acc = accessSummary(plan as any);
                        if (acc.mantiene.length === 0 && acc.noIncluye.length === 0) return null;
                        return (
                          <div className="text-sm space-y-1">
                            {acc.mantiene.length > 0 && <p className="text-foreground">Mantenés: {acc.mantiene.join(", ")}.</p>}
                            {acc.noIncluye.length > 0 && <p className="text-muted-foreground">No incluye: {acc.noIncluye.join(", ")}.</p>}
                          </div>
                        );
                      })()}
                      {plan.descripcion && <p className="text-sm text-secondary-foreground">{plan.descripcion}</p>}
                      {plan.tipo === "programa" && plan.max_inscripciones && (
                        <p className="text-xs text-muted-foreground">
                          {(plan.max_inscripciones - (plan.inscripciones_actuales || 0))} cupos disponibles
                        </p>
                      )}
                      {(() => {
                        if (plan.categoria === "pausa") return null;
                        const feats = Array.isArray(plan.features) ? plan.features : [];
                        if (feats.length === 0) return null;
                        return (
                          <ul className="space-y-1.5">
                            {feats.map((f, i) => (
                              <li key={i} className={`flex items-start gap-2 text-sm ${f.included ? "text-muted-foreground" : "text-muted-foreground/70 line-through decoration-destructive/40"}`}>
                                {f.included ? (
                                  <Check className={`w-4 h-4 mt-0.5 shrink-0 ${isSelected ? "text-primary" : "text-emerald-500"}`} />
                                ) : (
                                  <X className="w-4 h-4 mt-0.5 shrink-0 text-destructive" />
                                )}
                                <span>{f.text}</span>
                              </li>
                            ))}
                          </ul>
                        );
                      })()}

                      {plan.tipo === "programa" && plan.whatsapp_url && (
                        <a
                          href={plan.whatsapp_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2 hover:text-primary/80"
                        >
                          Tengo dudas, quiero hablar con el equipo
                        </a>
                      )}
                    </div>
                    {isSelected && (
                      <div className="absolute top-4 right-4 w-6 h-6 rounded-full gold-gradient flex items-center justify-center">
                        <Check className="w-3 h-3 text-primary-foreground" />
                      </div>
                    )}
                  </button>
                  {cardBlock?.planId === plan.id && error && (
                    <div role="alert" className="md:col-span-3 text-sm text-destructive bg-destructive/10 rounded-md p-3 space-y-2">
                      <p>{error}</p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Button variant="outline" size="sm" onClick={() => navigate("/alumno/pagos")}>Ir a Mis planes y pagos</Button>
                        {cardBlock.offerNextPeriod && activeGrupalPlan?.fechaFin && (
                          <Button variant="gold" size="sm" onClick={() => handleChooseNextPeriod(plan.id)}>
                            Elegir {formatLocalDate(computeNextPeriodFromFechaFin(activeGrupalPlan.fechaFin).fechaInicio)} en adelante y continuar
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                  {isSelected && (
                    <div className="md:col-span-3 animate-fade-in">
                      <Button
                        variant="gold"
                        size="lg"
                        className="w-full md:max-w-md md:mx-auto flex"
                        onClick={handleContinueFromPlan}
                        disabled={!paymentReady}
                      >
                        Continuar con {selectedPlan?.nombre ?? plan.nombre}
                      </Button>
                    </div>
                  )}
                  </div>
                );
              })}
            </div>

            {scheduleAfterPausa && pausaNextStart && (
              <div className="max-w-md mx-auto text-sm text-muted-foreground bg-primary/10 border border-primary/30 rounded-md p-3 text-center">
                Tu pausa sigue vigente. El plan que elijas va a arrancar el{" "}
                <strong className="text-foreground">{formatLocalDate(pausaNextStart.fechaInicio)}</strong>, cuando termine la pausa.
              </div>
            )}

            {error && !cardBlock && (
              <div className="max-w-md mx-auto text-sm text-destructive bg-destructive/10 rounded-md p-3 text-center space-y-3">
                <p>{error}</p>
                {pausaBlocked && (
                  <div className="space-y-2">
                    {pausaNextStart && (
                      <button
                        onClick={handleScheduleAfterPausa}
                        className="w-full rounded-md bg-primary text-primary-foreground text-sm font-semibold py-2"
                      >
                        Arrancar este plan cuando termine mi pausa ({formatLocalDate(pausaNextStart.fechaInicio)})
                      </button>
                    )}
                    <button
                      onClick={handleEndPausaNow}
                      disabled={endingPausa}
                      className="w-full rounded-md border border-primary/50 text-foreground text-sm font-semibold py-2 disabled:opacity-60"
                    >
                      {endingPausa ? "Terminando pausa..." : "Terminar mi pausa ahora y empezar ya"}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col items-center gap-4">
              <button onClick={handleExitPlans} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors">
                <ArrowLeft className="w-3 h-3" />
                Volver
              </button>
            </div>

          </>
        )}

        {/* STEP reingreso: elegir explícitamente qué mensualidad se paga */}
        {step === "select-period" && selectedPlan && selectedDiscount && reingresoCtx && (
          <div className="max-w-lg mx-auto space-y-6">
            <CheckoutSummaryCard
              planName={selectedPlan.nombre}
              precioBase={selectedDiscount.original}
              precioFinal={selectedDiscount.final}
              moneda={selectedPlan.moneda || "ARS"}
              frecuencia={selectedPlan.frecuencia}
              discountName={selectedDiscount.discount?.nombre}
              discountValue={selectedDiscount.discount?.valor}
              discountType={selectedDiscount.discount?.tipo}
              collapsible
            />
            <ReingresoPeriodStep
              options={reingresoCtx.opciones}
              planName={selectedPlan.nombre}
              precioFinal={selectedDiscount.final}
              moneda={selectedPlan.moneda || "ARS"}
              ultimaCobertura={reingresoCtx.ultimaCobertura}
              onSelect={handleSelectReingresoPeriod}
              onBack={() => setStep("select-plan")}
            />
          </div>
        )}

        {/* STEP 2 (programs only): Select Modality */}

        {step === "select-modality" && selectedPlan && selectedDiscount && hasCuotas && (
          <div className="max-w-lg mx-auto space-y-6">
            <CheckoutSummaryCard
              planName={selectedPlan.nombre}
              precioBase={selectedDiscount.original}
              precioFinal={selectedDiscount.final}
              moneda={selectedPlan.moneda || "ARS"}
              frecuencia={selectedPlan.frecuencia}
              discountName={selectedDiscount.discount?.nombre}
              discountValue={selectedDiscount.discount?.valor}
              discountType={selectedDiscount.discount?.tipo}
              collapsible
            />
            <CheckoutModalityStep
              precioFinal={selectedDiscount.final}
              moneda={selectedPlan.moneda || "ARS"}
              cuotasCantidad={selectedPlan.cuotas_cantidad ?? 0}
              cuotaValor={selectedPlan.cuota_valor ?? 0}
              onSelect={handleSelectModality}
              onBack={() => setStep("select-plan")}
            />
          </div>
        )}

        {advance && !advance.subId && advanceMatches && selectedDiscount && paymentReady && (
          <p className="text-center text-sm font-medium">
            Anticipo de {monthLabel(advance.fechaInicio)} · {formatPrice(selectedDiscount.final, selectedPlan?.moneda ?? "ARS")}
          </p>
        )}
        {pendingQuote && (
          <p className="text-center text-sm text-muted-foreground">
            Mensualidad de {monthLabel(pendingQuote.fecha_inicio)} · {formatPrice(pendingQuote.precio_final, selectedPlan?.moneda ?? "ARS")}
          </p>
        )}
        {!paymentReady && selected && (
          <p role="status" className="text-center text-sm text-muted-foreground">
            {!advanceMatches && !pendingQuoteQuery.isFetching ? ADVANCE_CHANGED : pendingQuoteQuery.error instanceof Error ? pendingQuoteQuery.error.message : "Estamos confirmando la tarifa y los descuentos de esta mensualidad. Si no avanza, recargá la página."}
          </p>
        )}
        {/* STEP 2/3: Select Payment Method */}
        {step === "select-method" && selectedPlan && selectedDiscount && (
          <div className="max-w-lg mx-auto space-y-6">
            <CheckoutSummaryCard
              planName={selectedPlan.nombre}
              precioBase={selectedDiscount.original}
              precioFinal={selectedDiscount.final}
              moneda={selectedPlan.moneda || "ARS"}
              frecuencia={selectedPlan.frecuencia}
              modality={modality}
              cuotasCantidad={selectedPlan.cuotas_cantidad}
              cuotaValor={selectedPlan.cuota_valor}
              discountName={selectedDiscount.discount?.nombre}
              discountValue={selectedDiscount.discount?.valor}
              discountType={selectedDiscount.discount?.tipo}
              collapsible
            />
            <CheckoutMethodStep
              onSelect={handleSelectMethod}
              processing={processing || !paymentReady}
              onBack={advance ? handleExitPlans : () => setStep(hasCuotas ? "select-modality" : "select-plan")}
              transferOnly={selectedPlan?.categoria === "asesoria"}
            />
          </div>
        )}

        {/* STEP 3/4: Confirm */}
        {step === "confirm" && selectedPlan && selectedDiscount && paymentMethod && (
          <div className="max-w-lg mx-auto space-y-6">
            <CheckoutConfirmStep
              planName={selectedPlan.nombre}
              frecuencia={selectedPlan.frecuencia}
              precioBase={selectedDiscount.original}
              precioFinal={selectedDiscount.final}
              moneda={selectedPlan.moneda || "ARS"}
              modality={modality}
              cuotasCantidad={selectedPlan.cuotas_cantidad}
              cuotaValor={selectedPlan.cuota_valor}
              paymentMethod={paymentMethod}
              discountName={selectedDiscount.discount?.nombre}
              discountValue={selectedDiscount.discount?.valor}
              discountType={selectedDiscount.discount?.tipo}
              periodoLabel={
                (selectedPlan.categoria === "pausa" && !advance?.subId) || (!advance && selectedPlan.frecuencia !== "mensual")
                  ? null
                  : monthLabel(purchasePeriod.fechaInicio)
              }
              periodoInicio={selectedPlan.categoria === "pausa" && !advance?.subId ? null : purchasePeriod.fechaInicio}
              periodoFin={selectedPlan.categoria === "pausa" && !advance?.subId ? null : purchasePeriod.fechaFin}
              processing={processing || !paymentReady}
              onConfirm={handleConfirm}
              onBack={() => setStep("select-method")}
            />
          </div>
        )}

        {/* Error at any step */}
        {error && step !== "select-plan" && (
          <div className="max-w-md mx-auto text-sm text-destructive bg-destructive/10 rounded-md p-3 text-center space-y-3">
            <p>{error}</p>
            {pausaBlocked && (
              <div className="space-y-2">
                {pausaNextStart && (
                  <button
                    onClick={handleScheduleAfterPausa}
                    className="w-full rounded-md bg-primary text-primary-foreground text-sm font-semibold py-2"
                  >
                    Arrancar este plan cuando termine mi pausa ({formatLocalDate(pausaNextStart.fechaInicio)})
                  </button>
                )}
                <button
                  onClick={handleEndPausaNow}
                  disabled={endingPausa}
                  className="w-full rounded-md border border-primary/50 text-foreground text-sm font-semibold py-2 disabled:opacity-60"
                >
                  {endingPausa ? "Terminando pausa..." : "Terminar mi pausa ahora y continuar"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Diálogo de confirmación de Pausa */}
      {pausaDialogPlanId && alumnoId && (
        <PausaConfirmDialog
          open={!!pausaDialogPlanId}
          alumnoId={alumnoId}
          planNombre={planes.find(p => p.id === pausaDialogPlanId)?.nombre || "Pausa"}
          onCancel={() => setPausaDialogPlanId(null)}
          onConfirm={handleConfirmPausa}
        />
      )}
    </div>
  );
};

export default PlanSelection;
