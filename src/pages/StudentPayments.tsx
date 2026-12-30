import { PAUSA_COVER_ESTADOS } from "../../supabase/functions/renew-monthly-subscriptions/pausa-cover";
import { advanceState } from "@/lib/advanceCheckout";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatPrice } from "@/lib/currency";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import { ArrowLeft, CreditCard, Clock, CheckCircle2, XCircle, ExternalLink, RefreshCw, ArrowRightLeft, Ban, AlertTriangle, Plus, FileText, Download, ChevronDown, Pause } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import ChangePlanDrawer from "@/components/ChangePlanDrawer";
import ChangePlanScopeDialog from "@/components/ChangePlanScopeDialog";
import { getEffectiveSubStatus } from "@/lib/subscriptionStatus";
import { daysUntil, setEarlyRenewal, clearEarlyRenewal, EARLY_RENEWAL_WINDOW_DAYS } from "@/lib/earlyRenewal";
import { setReuseSubId, clearReuseSubId } from "@/lib/paymentReuseSub";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import logo from "@/assets/logo.png";
import BottomNav from "@/components/BottomNav";
import RequestBajaDialog from "@/components/student/RequestBajaDialog";
import { PausaAlternativaPendiente } from "@/components/student/PausaAlternativaBaja";
import { bajaAvisoAlumno, bajaProgramada, type BajaSolicitudLite } from "@/lib/bajaEscuela";
import type { Tables } from "@/integrations/supabase/types";
import {
  DEBT_PAY_COPY, INSTITUTIONAL_WHATSAPP_URL, debtPayment, formatPeriodo, parsePortalAction, paymentStanding, pendienteAnchor,
  realPendientes, resolvePortalAction, vencimientoLabel, type PendienteMensualidad,
} from "@/lib/portalPagos";
import { getPendingSubscriptionQuote } from "@/lib/pendingSubscriptionQuote";
import { todayAR } from "@/lib/scheduledTariff";
import { activityKey, UPCOMING_STEP, type UpcomingRow } from "@/lib/proximosMeses";
import { useProximosMeses } from "@/hooks/useProximosMeses";
import { PAGAR_CUOTA_PARAM, mostrarPausaEnBajaEnRevision } from "@/lib/pausaOferta";
import ProximosMesesSection from "@/components/alumno/ProximosMesesSection";

type Alumno = Tables<"alumnos">;

interface SubscriptionRecord {
  id: string;
  plan_id: string;
  estado: string;
  created_at: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  mp_status: string | null;
  auto_renovacion: boolean;
  auto_cobro_activo: boolean;
  mp_preapproval_id: string | null;
  mp_preapproval_status: string | null;
  cancelada_at: string | null;
  descuento_id: string | null;
  precio_base: number | null;
  precio_final: number | null;
  plan: {
    nombre: string;
    precio: number;
    frecuencia: string;
    permite_auto_cobro?: boolean;
    categoria?: string | null;
    moneda?: string | null;
    tipo?: string | null;
    tipo_consumo?: string | null;
  } | null;
  descuento: {
    nombre: string;
    valor: number;
    tipo: string;
    categoria: string;
  } | null;
}

const statusConfig: Record<string, {
  icon: React.ReactNode;
  label: string;
  message: string;
  badgeClass: string;
}> = {
  pendiente_verificacion: {
    icon: <Clock className="w-4 h-4" />,
    label: "Pendiente de validación",
    message: "Tu pago está siendo revisado por administración.",
    badgeClass: "bg-yellow-500/10 text-yellow-500 border-yellow-500/30",
  },
  activa: {
    icon: <CheckCircle2 className="w-4 h-4" />,
    label: "Activo",
    message: "Tu plan está vigente.",
    badgeClass: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  },
  rechazada: {
    icon: <XCircle className="w-4 h-4" />,
    label: "Rechazado",
    message: "Hubo un problema con el pago informado.",
    badgeClass: "bg-destructive/10 text-destructive border-destructive/30",
  },
  pendiente: {
    icon: <Clock className="w-4 h-4" />,
    label: "Pendiente",
    message: "Suscripción pendiente de pago.",
    badgeClass: "bg-yellow-500/10 text-yellow-500 border-yellow-500/30",
  },
  pago_pendiente: {
    icon: <AlertTriangle className="w-4 h-4" />,
    label: "Pago pendiente",
    message: "Tu plan venció. Regularizá tu pago antes del día 5 para mantener tu acceso completo.",
    badgeClass: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  },
  acceso_pausado: {
    icon: <XCircle className="w-4 h-4" />,
    label: "Acceso pausado",
    message: "Tu acceso está pausado por pago pendiente. Cuando regularices tu mensualidad, reactivamos tu plan.",
    badgeClass: "bg-destructive/10 text-destructive border-destructive/30",
  },
  vencida: {
    icon: <XCircle className="w-4 h-4" />,
    label: "Vencida",
    message: "Tu suscripción venció.",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
  cancelada: {
    icon: <Ban className="w-4 h-4" />,
    label: "Cancelada",
    message: "Tu suscripción fue cancelada.",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
  finalizada: {
    icon: <CheckCircle2 className="w-4 h-4" />,
    label: "Finalizada",
    message: "Tu plan finalizó.",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
  pausada: {
    icon: <Pause className="w-4 h-4" />,
    label: "En pausa",
    message: "Tu plan está en pausa.",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
  conciliada: {
    icon: <CheckCircle2 className="w-4 h-4" />,
    label: "Conciliada",
    message: "Este registro fue conciliado.",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
  registro_historico: {
    icon: <FileText className="w-4 h-4" />,
    label: "Registro histórico",
    message: "Registro histórico.",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
};

statusConfig.pausa = statusConfig.pausada;
statusConfig.conciliado = statusConfig.conciliada;

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return "—";
  try {
    return new Date(dateStr + (dateStr.includes("T") ? "" : "T12:00:00")).toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
};

const getEffectiveStatus = (sub: SubscriptionRecord): string => {
  return getEffectiveSubStatus({
    estado: sub.estado,
    fecha_fin: sub.fecha_fin,
    cancelada_at: sub.cancelada_at,
  });
};

const hasRealAutoCharge = (sub: SubscriptionRecord): boolean =>
  Boolean(sub.auto_cobro_activo && sub.mp_preapproval_id);

const hasPendingAutoChargeAuth = (sub: SubscriptionRecord): boolean =>
  Boolean(
    sub.mp_preapproval_id &&
    !sub.auto_cobro_activo &&
    sub.mp_preapproval_status &&
    !["cancelled", "paused", "rejected"].includes(sub.mp_preapproval_status)
  );

const StudentPayments = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isImpersonating, targetAlumno } = useImpersonation();
  const readOnly = isImpersonating;
  const [alumno, setAlumno] = useState<Alumno | null>(null);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [facturasBySub, setFacturasBySub] = useState<Record<string, { id: string; numero_comprobante: string | null; estado: string }>>({});
  const [downloadingFacturaId, setDownloadingFacturaId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [changePlanSub, setChangePlanSub] = useState<SubscriptionRecord | null>(null);
  const [scopeDialogSub, setScopeDialogSub] = useState<SubscriptionRecord | null>(null);
  const [bajaDialogOpen, setBajaDialogOpen] = useState(false);
  const [pendingBaja, setPendingBaja] = useState<({ id: string; created_at: string } & BajaSolicitudLite) | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [historyOpen, setHistoryOpen] = useState(false);
  // Mensualidades realmente pendientes (saldo canónico). null = no se pudo consultar: no se afirma nada.
  const [pendientes, setPendientes] = useState<PendienteMensualidad[] | null>(null);
  const [actionNotice, setActionNotice] = useState<{ title: string; body: string; offerPlans: boolean } | null>(null);
  const [highlightSubId, setHighlightSubId] = useState<string | null>(null);
  const advanceLock = useRef(false);
  // Llegada desde la oferta de pausa ya aceptada: se abre el pago normal de esa misma cuota, una sola vez.
  const autoPaySub = useRef<string | null>(new URLSearchParams(window.location.search).get(PAGAR_CUOTA_PARAM));
  const [payingId, setPayingId] = useState<string | null>(null);
  const [retryingPend, setRetryingPend] = useState(false);
  // Próximos meses: proyección en memoria (nada se genera por mirar).
  const [upcomingCount, setUpcomingCount] = useState(UPCOMING_STEP);
  const upcomingSubs = useMemo(() => subscriptions.map((s) => ({
    id: s.id, plan_id: s.plan_id, effective: getEffectiveStatus(s), cancelada_at: s.cancelada_at,
    fecha_inicio: s.fecha_inicio, fecha_fin: s.fecha_fin, precio_base: s.precio_base, precio_final: s.precio_final,
    autoCharge: hasRealAutoCharge(s) || hasPendingAutoChargeAuth(s) || Boolean(s.mp_preapproval_id && s.mp_preapproval_status === "authorized"), plan: s.plan,
  })), [subscriptions]);
  const upcoming = useProximosMeses({
    subs: upcomingSubs, pendientes, today: todayAR(), months: upcomingCount,
    bajaDesde: pendingBaja?.estado === "programada" ? pendingBaja.efectiva_desde ?? null : null,
  });
  // Saldo canónico de mensualidades. Si la consulta falla devuelve null: no se afirma ni deuda ni "al día".
  const fetchPendientes = async (alumnoId: string): Promise<PendienteMensualidad[] | null> => {
    const { data, error } = await supabase.rpc("alumno_mensualidades_pendientes", { p_alumno_id: alumnoId });
    if (error) return null;
    return ((data ?? []) as PendienteMensualidad[]).map((r) => ({ ...r, saldo: Number(r.saldo), importe: r.importe == null ? null : Number(r.importe) }));
  };
  const toggleExpanded = (id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    let cancelled = false;

    const load = async (session: { user: { email?: string; id: string } } | null) => {
      if (cancelled) return;
      let alumnoData: Alumno | null = null;

      if (isImpersonating && targetAlumno) {
        alumnoData = targetAlumno;
      } else {
        if (!session?.user?.email) { navigate("/"); return; }
        const { data } = await supabase
          .from("alumnos")
          .select("*")
          .eq("email", (session.user.email || "").toLowerCase().trim())
          .maybeSingle();
        if (!data) { navigate("/"); return; }
        alumnoData = data;
      }

      if (cancelled) return;
      setAlumno(alumnoData);

      const { data: subs } = await supabase
        .from("suscripciones")
        .select("id, estado, created_at, fecha_inicio, fecha_fin, mp_status, auto_renovacion, auto_cobro_activo, mp_preapproval_id, mp_preapproval_status, cancelada_at, plan_id, descuento_id, precio_base, precio_final, planes(nombre, precio, frecuencia, permite_auto_cobro, categoria, moneda, tipo, tipo_consumo), descuentos(nombre, valor, tipo, categoria)")
        .eq("alumno_id", alumnoData.id)
        .order("created_at", { ascending: false });

      if (cancelled) return;
      if (subs) {
        const mapped: SubscriptionRecord[] = subs.map((s: any) => ({
          id: s.id,
          plan_id: s.plan_id,
          estado: s.estado,
          created_at: s.created_at,
          fecha_inicio: s.fecha_inicio,
          fecha_fin: s.fecha_fin,
          mp_status: s.mp_status,
          auto_renovacion: s.auto_renovacion ?? false,
          auto_cobro_activo: s.auto_cobro_activo ?? false,
          mp_preapproval_id: s.mp_preapproval_id ?? null,
          mp_preapproval_status: s.mp_preapproval_status ?? null,
          cancelada_at: s.cancelada_at,
          descuento_id: s.descuento_id,
          precio_base: s.precio_base,
          precio_final: s.precio_final,
          plan: s.planes ? { nombre: s.planes.nombre, precio: s.planes.precio, frecuencia: s.planes.frecuencia, permite_auto_cobro: s.planes.permite_auto_cobro ?? false, categoria: s.planes.categoria ?? null, moneda: s.planes.moneda ?? null, tipo: s.planes.tipo ?? null, tipo_consumo: s.planes.tipo_consumo ?? null } : null,
          descuento: s.descuentos ? { nombre: s.descuentos.nombre, valor: s.descuentos.valor, tipo: s.descuentos.tipo, categoria: s.descuentos.categoria } : null,
        }));
        setSubscriptions(mapped);
      }

      // Pendientes reales: misma fuente que el recordatorio mensual. Si falla, no se muestra deuda ni "al día".
      const pend = await fetchPendientes(alumnoData.id);
      if (!cancelled) setPendientes(pend);

      // Cargar facturas aprobadas del alumno para mostrar botón "Descargar factura"
      const { data: facts } = await supabase
        .from("facturas")
        .select("id, referencia_id, numero_comprobante, estado")
        .eq("alumno_id", alumnoData.id)
        .eq("referencia_tipo", "suscripcion")
        .eq("estado", "emitida");
      if (!cancelled && facts) {
        const map: Record<string, { id: string; numero_comprobante: string | null; estado: string }> = {};
        for (const f of facts as any[]) {
          if (f.referencia_id) map[f.referencia_id] = { id: f.id, numero_comprobante: f.numero_comprobante, estado: f.estado };
        }
        setFacturasBySub(map);
      }

      // Verificar si hay una solicitud de baja pendiente
      const { data: bajaPend } = await supabase
        .from("bajas_solicitudes")
        .select("*")
        .eq("alumno_id", alumnoData.id)
        .in("estado", ["solicitada", "programada"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!cancelled) setPendingBaja(bajaPend ?? null);

      setLoading(false);
    };

    // Listen for auth changes (token refresh on app reopen, session restore)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) load(session);
    });

    // Also check current session immediately
    supabase.auth.getSession().then(({ data: { session } }) => {
      load(session);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [navigate, isImpersonating, targetAlumno]);

  // Al volver desde Mercado Pago (back_url), MP agrega ?preapproval_id=... a la URL.
  // Consultamos a MP el estado real y sincronizamos la fila — el webhook también
  // lo hace, pero puede llegar después de que el alumno ya esté mirando esta pantalla.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const preapprovalId = params.get("preapproval_id");
    if (!preapprovalId) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sync-mp-preapproval`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ preapproval_id: preapprovalId }),
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (data?.authorized) {
          toast({ title: "Renovación automática activada", description: "Mercado Pago confirmó la autorización. Vas a recibir el cobro al cierre de cada período." });
        } else if (data?.status === "pending") {
          toast({ title: "Autorización pendiente", description: "Todavía no recibimos la confirmación de Mercado Pago. Si autorizaste, puede tardar unos minutos.", variant: "destructive" });
        } else if (data?.status) {
          toast({ title: "Mercado Pago respondió", description: `Estado de la autorización: ${data.status}.`, variant: "destructive" });
        }
      } catch {
        // silent
      } finally {
        // Limpiar query params para evitar re-disparos al refrescar
        const clean = window.location.pathname;
        window.history.replaceState({}, "", clean);
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Enlaces del mail mensual: ?action=gestionar | cambiar-plan | pausa | baja | pagar(&sub=)
  // Se aplican una vez que cargaron los datos. Ninguno modifica nada: abren la gestión o explican el estado.
  useEffect(() => {
    if (loading) return;
    const { action, subId } = parsePortalAction(window.location.search);
    if (!action) return;
    const manageable = [...subscriptions].sort((a, b) =>
      Number((a.fecha_inicio ?? "").slice(0, 10) > todayAR()) - Number((b.fecha_inicio ?? "").slice(0, 10) > todayAR())
    ).find((s) => {
      if (s.estado === "cancelada" || s.cancelada_at) return false;
      const eff = getEffectiveStatus(s);
      return eff === "activa" || eff === "pendiente_verificacion" || eff === "pendiente" || eff === "pago_pendiente";
    });
    const reales = realPendientes(pendientes);
    const step = resolvePortalAction(action, {
      hasManageablePlan: !!manageable,
      onPausa: manageable?.plan?.categoria === "pausa",
      pendingCount: reales.length,
      subRequested: !!subId,
      subFound: pendientes === null ? null : reales.some((p) => p.suscripcion_id === subId),
      bajaProgramada: bajaProgramada(pendingBaja),
    });
    const scrollTo = (id: string) => window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    // Limpiar la URL antes de actuar para que no se repita al refrescar
    window.history.replaceState({}, "", window.location.pathname);
    if (step.kind === "open-baja") setBajaDialogOpen(true);
    else if (step.kind === "open-change-plan" && manageable) setScopeDialogSub(manageable);
    else if (step.kind === "go-pausa") {
      if (readOnly) return;
      if (alumno?.id) localStorage.setItem("registro_alumno_id", alumno.id);
      clearEarlyRenewal();
      navigate("/planes?categoria=pausa&returnTo=/alumno/pagos");
    } else if (step.kind === "show-options" && manageable) {
      setExpandedIds((prev) => new Set(prev).add(manageable.id));
      scrollTo(`plan-${manageable.id}`);
    } else if (step.kind === "show-pending") {
      // Solo resalta y desplaza: nunca abre un pago ni otro pendiente.
      const exact = subId && reales.some((p) => p.suscripcion_id === subId) ? subId : null;
      setHighlightSubId(exact);
      scrollTo(exact ? pendienteAnchor(exact) : "estado-pagos");
    } else if (step.kind === "notice") {
      setActionNotice({ title: step.title, body: step.body, offerPlans: step.offerPlans });
      scrollTo("aviso-accion");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);


  // Categorize
  const todayStr = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })();

  const activeSubsRaw = subscriptions.filter(s => {
    // Excluir canceladas (aunque sigan vigentes hasta fecha_fin): pasan a historial
    if (s.estado === "cancelada" || s.cancelada_at) return false;
    const eff = getEffectiveStatus(s);
    return eff === "activa" || eff === "pendiente_verificacion" || eff === "pendiente" || eff === "pago_pendiente";
  });

  // Capa 3 — Dedup defensivo en frontend.
  // Si hay varias suscripciones activas para el mismo plan_id + fecha_fin,
  // mostramos una sola fila para no duplicar el "Total mensual" mientras
  // se audita la base. Prioridad de "ganadora":
  //   1) mp_status === 'approved' con mp_payment_id
  //   2) la más antigua por created_at
  // No se modifica la base; solo se oculta visualmente la duplicada.
  const dedupKey = (s: SubscriptionRecord) => `${s.plan_id || "noplan"}__${s.fecha_fin || "nofin"}`;
  const groups = new Map<string, SubscriptionRecord[]>();
  for (const s of activeSubsRaw) {
    const k = dedupKey(s);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(s);
  }
  const activeSubs: SubscriptionRecord[] = [];
  const hiddenDuplicateIds = new Set<string>();
  for (const list of groups.values()) {
    if (list.length === 1) {
      activeSubs.push(list[0]);
      continue;
    }
    const sorted = [...list].sort((a, b) => {
      const aMp = a.mp_status === "approved" ? 0 : 1;
      const bMp = b.mp_status === "approved" ? 0 : 1;
      if (aMp !== bMp) return aMp - bMp;
      // misma prioridad MP → más antigua gana
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });
    const winner = sorted[0];
    activeSubs.push(winner);
    for (const loser of sorted.slice(1)) hiddenDuplicateIds.add(loser.id);
    console.warn(
      "[StudentPayments] Duplicado detectado y ocultado en UI",
      { plan_id: winner.plan_id, fecha_fin: winner.fecha_fin, winner: winner.id, hidden: sorted.slice(1).map(s => s.id) }
    );
  }
  const historicSubs = subscriptions.filter(s => !activeSubs.includes(s) && !hiddenDuplicateIds.has(s.id));

  // Baja de la escuela ya aprobada y todavía con acceso: no se ofrece renovar, cambiar, pausar ni otra baja.
  const bajaProg = bajaProgramada(pendingBaja);

  /** Cancela el débito automático. Solo "confirmada" si Mercado Pago lo confirmó; "sin_confirmar" = detenido en la app y avisado a administración. */
  const cancelAutoCharge = async (subId: string): Promise<"confirmada" | "sin_confirmar" | "error"> => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cancel-mp-preapproval`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ suscripcion_id: subId }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok === true) return "confirmada";
      return data?.local_blocked ? "sin_confirmar" : "error";
    } catch {
      return "error";
    }
  };

  const handleToggleRenovacion = async (sub: SubscriptionRecord) => {
    if (readOnly) return;
    setTogglingId(sub.id);
    try {
      if (hasRealAutoCharge(sub) || hasPendingAutoChargeAuth(sub)) {
        const mp = await cancelAutoCharge(sub.id);
        if (mp === "error") throw new Error("No pudimos desactivar la renovación. Probá de nuevo o escribinos.");
        setSubscriptions(prev => prev.map(s => s.id === sub.id ? {
          ...s,
          auto_renovacion: false,
          auto_cobro_activo: false,
          mp_preapproval_status: mp === "confirmada" ? "cancelled" : s.mp_preapproval_status,
        } : s));
        toast(mp === "confirmada"
          ? { title: "Renovación desactivada", description: "No se cobrará automáticamente el próximo período." }
          : { title: "Renovación detenida en la app", description: "Todavía no pudimos confirmar la cancelación en Mercado Pago. Administración ya fue avisada; si ves un cobro, escribinos y lo resolvemos." });
        return;
      }
      if (bajaProg) return;

      const amount = sub.precio_final ?? sub.precio_base ?? sub.plan?.precio ?? 0;
      if (!alumno?.email || !amount) throw new Error("missing data");
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-mp-preapproval`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          payer_email: alumno.email,
          suscripcion_id: sub.id,
          alumno_id: alumno.id,
          plan_id: sub.plan_id,
          transaction_amount: amount,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "No se pudo crear la autorización");
      if (data?.init_point) {
        toast({ title: "Autorización requerida", description: "Te llevamos a Mercado Pago para autorizar el cobro automático." });
        window.location.href = data.init_point;
        return;
      }
      setSubscriptions(prev => prev.map(s => s.id === sub.id ? {
        ...s,
        auto_renovacion: true,
        auto_cobro_activo: data?.status === "authorized",
        mp_preapproval_id: data?.preapproval_id ?? s.mp_preapproval_id,
        mp_preapproval_status: data?.status ?? s.mp_preapproval_status,
      } : s));
      toast({ title: "Renovación autorizada", description: "Mercado Pago quedó habilitado para cobrar el próximo período." });
    } catch (err: any) {
      toast({ title: "No se pudo actualizar", description: err?.message || "No se pudo actualizar la renovación automática.", variant: "destructive" });
    } finally {
      setTogglingId(null);
    }
  };

  const handleCancelSubscription = async (sub: SubscriptionRecord) => {
    if (readOnly) return;
    setCancellingId(sub.id);
    const cancelledAt = new Date().toISOString();
    // Solo se anota «cancelled» si Mercado Pago lo confirmó.
    const mp = hasRealAutoCharge(sub) || hasPendingAutoChargeAuth(sub) ? await cancelAutoCharge(sub.id) : null;
    const mpStatus = mp === "confirmada" ? "cancelled" : sub.mp_preapproval_status;
    const { error } = await supabase
      .from("suscripciones")
      .update({
        estado: "cancelada",
        cancelada_at: cancelledAt,
        cancelada_motivo: "Cancelada por el alumno",
        auto_renovacion: false,
        auto_cobro_activo: false,
        mp_preapproval_status: mpStatus,
      } as any)
      .eq("id", sub.id);
    setCancellingId(null);
    if (error) {
      toast({ title: "Error", description: "No se pudo cancelar.", variant: "destructive" });
    } else {
      setSubscriptions(prev => prev.map(s => s.id === sub.id ? { ...s, estado: "cancelada", cancelada_at: cancelledAt, auto_renovacion: false, auto_cobro_activo: false, mp_preapproval_status: mpStatus } : s));
      toast({
        title: "Suscripción cancelada",
        description: `${sub.plan?.nombre || "Plan"}: acceso disponible hasta ${formatDate(sub.fecha_fin)}.`
          + (mp && mp !== "confirmada" ? " Todavía no pudimos confirmar la cancelación del débito en Mercado Pago: si ves un cobro, escribinos." : ""),
      });
    }
  };

  const handleDownloadFactura = async (facturaId: string) => {
    setDownloadingFacturaId(facturaId);
    try {
      const { data, error } = await supabase.functions.invoke("generate-factura-pdf", { body: { factura_id: facturaId } });
      if (error) throw error;
      const url = (data as any)?.signed_url;
      if (!url) throw new Error("No se pudo generar el enlace de descarga");
      window.open(url, "_blank");
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "No se pudo descargar la factura", variant: "destructive" });
    } finally {
      setDownloadingFacturaId(null);
    }
  };


  const handleChangePlan = () => {
    if (readOnly) return;
    if (alumno) {
      localStorage.setItem("registro_alumno_id", alumno.id);
      // No marcamos "alumno_renewal" porque este botón es para AGREGAR otro plan,
      // no para renovar. Si lo marcáramos y el alumno ya tiene acceso vigente,
      // /planes lo rebotaría a /alumno.
      localStorage.removeItem("alumno_renewal");
    }
    navigate("/planes?returnTo=/alumno/pagos");
  };


  // Pago de un plan desde esta pantalla (misma acción para la tarjeta del plan y para "Pendientes de pago").
  const goToCheckoutFor = (sub: SubscriptionRecord, skipPlanPicker = false) => {
    if (readOnly) return;
    clearEarlyRenewal();
    clearReuseSubId();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const subEnd = sub.fecha_fin
      ? (() => {
          const [y, m, d] = sub.fecha_fin!.substring(0, 10).split("-").map(Number);
          return new Date(y, m - 1, d);
        })()
      : null;
    const stillCoversCurrentPeriod = subEnd ? subEnd.getTime() >= today.getTime() : false;
    if (skipPlanPicker && stillCoversCurrentPeriod) {
      setReuseSubId(sub.id);
    } else if (!skipPlanPicker && sub.fecha_fin) {
      setEarlyRenewal({
        subId: sub.id,
        planId: sub.plan_id,
        fechaFin: sub.fecha_fin,
        autoRenovacion: hasRealAutoCharge(sub),
      });
    }
    if (alumno?.id) localStorage.setItem("registro_alumno_id", alumno.id);
    localStorage.setItem("alumno_preselect_plan_id", sub.plan_id);
    localStorage.setItem("alumno_pay_pending_skip", "1");
    navigate("/planes?returnTo=/alumno/pagos");
  };

  const pendReales = realPendientes(pendientes);
  const quotedOf = (sub: SubscriptionRecord) => sub.precio_final ?? sub.precio_base ?? sub.plan?.precio ?? null;
  const debtSubOf = (sub: SubscriptionRecord) => ({
    id: sub.id, cancelada_at: sub.cancelada_at, fecha_inicio: sub.fecha_inicio, fecha_fin: sub.fecha_fin, effective: getEffectiveStatus(sub),
  });
  // undefined = sin saldo para esa suscripción; null = no se pudo consultar.
  const rowFor = (subId: string) => (pendientes === null ? null : pendReales.find((r) => r.suscripcion_id === subId));
  // Solo las mensualidades tienen saldo canónico acá; programas y clases sueltas siguen su propio circuito.
  const isMensualidad = (sub: SubscriptionRecord) => (sub.plan?.tipo ?? "suscripcion") === "suscripcion" && (sub.plan?.tipo_consumo ?? "mensual") === "mensual";

  const retryPendientes = async () => {
    if (!alumno?.id) return;
    setRetryingPend(true);
    try { setPendientes(await fetchPendientes(alumno.id)); } finally { setRetryingPend(false); }
  };

  // Pago de un pendiente: se revalida saldo y cotización en el momento del clic y solo se abre el pago
  // de esa misma suscripción y período. Nunca renueva otro período ni cobra el total por un saldo parcial.
  const openAdvance = (alumnoId: string, row: UpcomingRow) => {
    for (const k of ["alumno_renewal","alumno_from_vacation","upgrade_from_sub_id","upgrade_preselect_plan_id"]) localStorage.removeItem(k);
    clearEarlyRenewal();
    clearReuseSubId();
    if (row.subId) setReuseSubId(row.subId);
    else {
      const src = subscriptions.find(s => s.id === row.sourceSubId);
      if (!src?.fecha_fin) return;
      setEarlyRenewal({ subId: src.id, planId: row.planId, fechaFin: src.fecha_fin, autoRenovacion: false,
        periodo: { fechaInicio: row.fechaInicio, fechaFin: row.fechaFin } });
    }
    localStorage.setItem("registro_alumno_id", alumnoId);
    localStorage.setItem("alumno_preselect_plan_id", row.planId);
    localStorage.setItem("alumno_pay_pending_skip", "1");
    navigate("/planes?returnTo=/alumno/pagos", {state: advanceState(alumnoId, row)});
  };

  /** Pago de una fila de «Próximos meses». Cuota existente: mismo id y saldo. Proyección: checkout anclado a ese período. */
  const payUpcoming = async (row: UpcomingRow) => {
    if (readOnly || !alumno?.id || payingId || advanceLock.current) return;
    advanceLock.current = true;
    setPayingId(row.key);
    try {
      const fresh = await fetchPendientes(alumno.id);
      setPendientes(fresh);
      // Se revalida con el saldo recién leído: orden de meses, identidad, período, pagos parciales e importe.
      const now = upcoming.build(fresh).find((r) => r.key === row.key);
      if (fresh === null || !now || now.action.type !== "pay" || now.kind !== row.kind || now.subId !== row.subId) {
        toast({ title: "No abrimos el pago", description: now?.action.type === "anterior" ? `Pagá primero ${now.action.label}.` : now?.action.type === "coordinar" ? DEBT_PAY_COPY[now.action.motivo] : "Este mes cambió. Revisá la lista actualizada." });
        return;
      }
      const subId = row.subId;
      if (!subId) {
        // ¿Ya se generó la cuota de ese plan y período (pago que quedó a medias)? Se reanuda esa misma, sin crear otra.
        const quote = await getPendingSubscriptionQuote(alumno.id, row.planId, null, row.fechaInicio).catch(() => undefined);
        if (quote === undefined) { toast({ title: "No abrimos el pago", description: DEBT_PAY_COPY.incierta }); return; }
        if (quote) {
          // Otra pestaña generó la cuota. Leer también su estado antes de permitir pagar.
          window.location.reload();
          return;
        }
      } else {
        const sub = subscriptions.find((x) => x.id === subId);
        const inicio = sub?.fecha_inicio?.substring(0, 10);
        const q = sub && inicio ? await getPendingSubscriptionQuote(alumno.id, sub.plan_id, sub.id, inicio).catch(() => null) : null;
        const r = fresh === null ? null : realPendientes(fresh).find((x) => x.suscripcion_id === subId);
        const gate = debtPayment({ row: r, sub: sub ? debtSubOf(sub) : null, today: todayAR(), allowFuture: true,
          quoted: q && q.id === subId && q.plan_id === row.planId && q.fecha_fin === row.fechaFin && q.fecha_inicio === inicio ? q.precio_final : null });
        if (gate.mode !== "checkout") { toast({ title: "No abrimos el pago", description: DEBT_PAY_COPY[gate.motivo] }); return; }
      }
      if (subId) { openAdvance(alumno.id, row); return; }

      // Mes sin cuota: se confirma en el servidor que nada lo cubre ya (otra pestaña, renovación automática, pausa).
      const { data: taken, error: takenErr } = await supabase.from("suscripciones")
        .select("id, plan_id, planes(categoria)")
        .eq("alumno_id", alumno.id).is("cancelada_at", null)
        .in("estado", PAUSA_COVER_ESTADOS)
        .lte("fecha_inicio", row.fechaFin).gte("fecha_fin", row.fechaInicio);
      if (takenErr) { toast({ title: "No abrimos el pago", description: DEBT_PAY_COPY.incierta }); return; }
      const clash = ((taken as any[]) ?? []).some((t) => t.planes?.categoria === "pausa" || activityKey({ plan_id: t.plan_id, plan: t.planes }) === row.activity);
      const src = subscriptions.find((x) => x.id === row.sourceSubId);
      if (clash || !src?.fecha_fin) {
        toast({ title: "Ese mes ya tiene una cuota registrada", description: "Actualizamos la lista para que la veas." });
        window.location.reload();
        return;
      }
      openAdvance(alumno.id, row);
    } finally {
      advanceLock.current = false;
      setPayingId(null);
    }
  };

  useEffect(() => {
    const subId = autoPaySub.current;
    if (!subId || loading || pendientes === null) return;
    const row = upcoming.rows.find((r) => r.subId === subId);
    if (!row) return;
    autoPaySub.current = null;
    window.history.replaceState({}, "", window.location.pathname);
    if (row.action.type === "pay" && !readOnly) { void payUpcoming(row); return; }
    // No se puede pagar todavía (por ejemplo, hay un mes anterior pendiente): se muestra la cuota con su motivo.
    setHighlightSubId(subId);
    window.setTimeout(() => document.getElementById(pendienteAnchor(subId))?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, pendientes, upcoming.rows]);

  const payDebt = async (sub: SubscriptionRecord) => {
    if (readOnly || !alumno?.id || payingId) return;
    setPayingId(sub.id);
    try {
      const fresh = await fetchPendientes(alumno.id);
      setPendientes(fresh);
      const row = fresh === null ? null : realPendientes(fresh).find((r) => r.suscripcion_id === sub.id);
      let quoted: number | null = null;
      const inicio = sub.fecha_inicio?.substring(0, 10);
      if (row && inicio) {
        try {
          const q = await getPendingSubscriptionQuote(alumno.id, sub.plan_id, sub.id, inicio);
          if (q && q.id === sub.id && q.fecha_inicio === inicio) quoted = q.precio_final;
        } catch { quoted = null; }
      }
      const res = debtPayment({ row, sub: debtSubOf(sub), today: todayAR(), quoted });
      if (res.mode !== "checkout") {
        toast({ title: "No abrimos el pago", description: DEBT_PAY_COPY[res.motivo] });
        return;
      }
      clearEarlyRenewal();
      clearReuseSubId();
      setReuseSubId(sub.id);
      localStorage.setItem("registro_alumno_id", alumno.id);
      localStorage.setItem("alumno_preselect_plan_id", sub.plan_id);
      localStorage.setItem("alumno_pay_pending_skip", "1");
      navigate("/planes?returnTo=/alumno/pagos");
    } finally {
      setPayingId(null);
    }
  };

  const whatsappButton = (label: string) => (
    <Button variant="outline" className="w-full" asChild>
      <a href={INSTITUTIONAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">{label}</a>
    </Button>
  );

  // Misma decisión para "Pendientes de pago" y para la tarjeta del plan.
  const renderDebtAction = (sub: SubscriptionRecord | undefined, row: PendienteMensualidad | null | undefined, label: string) => {
    if (row === null) {
      return (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">No pudimos consultar tu saldo en este momento.</p>
          <Button variant="outline" className="w-full" disabled={retryingPend} onClick={retryPendientes}>{retryingPend ? "Consultando..." : "Reintentar"}</Button>
        </div>
      );
    }
    const gate = debtPayment({ row, sub: sub ? debtSubOf(sub) : null, today: todayAR(), quoted: sub ? quotedOf(sub) : null });
    if (gate.mode === "checkout" && sub && readOnly) {
      return <Button variant="gold" className="w-full" disabled>{label} · vista previa</Button>;
    }
    if (gate.mode === "checkout" && sub && !readOnly) {
      return (
        <Button variant="gold" className="w-full" disabled={payingId !== null} onClick={() => payDebt(sub)}>
          {payingId === sub.id ? "Verificando..." : label}
        </Button>
      );
    }
    if (gate.mode === "coordinar" && gate.motivo === "cubierta") {
      return <p className="text-xs text-muted-foreground">No figura saldo pendiente para este período. Si tenés dudas, escribinos.</p>;
    }
    return (
      <div className="space-y-2">
        {row && <p className="text-xs text-foreground">Saldo pendiente: <strong>{formatPrice(row.saldo, row.moneda || "ARS")}</strong></p>}
        {gate.mode === "coordinar" && <p className="text-xs text-muted-foreground">{DEBT_PAY_COPY[gate.motivo]}</p>}
        {whatsappButton("Coordinar el pago por WhatsApp")}
      </div>
    );
  };

  // Las cuotas de meses que todavía no empezaron no son deuda: se ven y se pagan en «Próximos meses».
  const esFuturo = (r: PendienteMensualidad) => (r.periodo_inicio ?? "").substring(0, 10) > todayAR();
  const pendExigibles = pendReales.filter((r) => !esFuturo(r));
  const hoyAR = todayAR();
  const futurePlan = (s: SubscriptionRecord) => (s.fecha_inicio ?? "").slice(0, 10) > hoyAR;
  const currentSubs = activeSubs.filter(s => !futurePlan(s));
  const futureSubs = activeSubs.filter(futurePlan);
  const standing = paymentStanding({
    pendientes: pendientes === null ? null : pendientes.filter((r) => !esFuturo(r)),
    activePlans: currentSubs.map((s) => ({ precio: s.precio_final ?? s.precio_base ?? s.plan?.precio ?? 0 })),
  });
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Cargando...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <ImpersonationBanner />

      <header className={`flex items-center gap-3 px-5 pt-5 pb-2 ${isImpersonating ? "mt-12" : ""}`}>
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="text-muted-foreground">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <img src={logo} alt="Ciclismo Reybaud" className="w-8 h-8" />
        <h1 className="text-lg font-heading font-semibold text-foreground uppercase tracking-wider">
          Mis planes y pagos
        </h1>
      </header>

      <main className="flex-1 px-4 pb-8">
        <div className="w-full max-w-md mx-auto space-y-6 animate-fade-in">

          <p className="text-sm text-muted-foreground text-center">
            Gestioná tus planes de forma simple
          </p>

          {actionNotice && (
            <div id="aviso-accion" role="status" className="scroll-mt-4 rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-4 space-y-2">
              <p className="text-sm font-semibold text-foreground">{actionNotice.title}</p>
              <p className="text-sm text-muted-foreground">{actionNotice.body}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {actionNotice.offerPlans && !readOnly && (
                  <Button variant="gold" size="sm" onClick={handleChangePlan}>Ver planes disponibles</Button>
                )}
                <Button variant="outline" size="sm" asChild>
                  <a href={INSTITUTIONAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>
                </Button>
              </div>
            </div>
          )}

          {/* ──────── Estado de pagos (saldo real) ──────── */}
          <section id="estado-pagos" aria-label="Estado de pagos" className="scroll-mt-4 space-y-3">
            {standing === "desconocido" && (
              <div className="rounded-xl border border-border bg-card/60 p-4 space-y-2">
                <p className="text-sm text-foreground">No pudimos consultar tu estado de pagos en este momento.</p>
                <p className="text-xs text-muted-foreground">No significa que tengas ni que no tengas saldo pendiente. Probá de nuevo en un momento.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" disabled={retryingPend} onClick={retryPendientes}>{retryingPend ? "Consultando..." : "Reintentar"}</Button>
                  <Button variant="outline" size="sm" asChild>
                    <a href={INSTITUTIONAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>
                  </Button>
                </div>
              </div>
            )}
            {standing === "pendiente" && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
                <h2 className="text-sm font-heading font-semibold uppercase tracking-wider text-foreground">
                  Pendientes de pago ({pendExigibles.length})
                </h2>
                {pendExigibles.map((d) => {
                  const sub = subscriptions.find((s) => s.id === d.suscripcion_id);
                  const venc = vencimientoLabel(d.periodo_fin, hoyAR);
                  const parcial = d.importe != null && d.saldo < d.importe - 0.01;
                  return (
                    <div key={d.suscripcion_id} id={pendienteAnchor(d.suscripcion_id)} aria-current={highlightSubId === d.suscripcion_id ? "true" : undefined} className={`scroll-mt-4 rounded-lg border bg-card/70 p-3 space-y-2 ${highlightSubId === d.suscripcion_id ? "border-primary ring-1 ring-primary" : "border-border"}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground">{d.plan_nombre || "Mensualidad"}</p>
                          <p className="text-xs text-muted-foreground">Período: {formatPeriodo(d.periodo_inicio, d.periodo_fin)}</p>
                          {venc && <p className="text-xs text-muted-foreground">{venc}</p>}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-base font-semibold text-foreground">{formatPrice(d.saldo, d.moneda || "ARS")}</p>
                          {parcial && <p className="text-[11px] text-muted-foreground">de {formatPrice(d.importe!, d.moneda || "ARS")}</p>}
                        </div>
                      </div>
                      {renderDebtAction(sub, d, "Pagar este pendiente")}
                    </div>
                  );
                })}
                <p className="text-xs text-muted-foreground">Si ya lo pagaste, escribinos por WhatsApp y lo revisamos.</p>
              </div>
            )}
            {standing === "al_dia" && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center gap-2 text-sm text-foreground">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> Estás al día. No tenés cuotas vencidas.
              </div>
            )}
            {standing === "sin_plan" && (
              <div className="rounded-xl border border-border bg-card/60 p-3 flex items-center gap-2 text-sm text-foreground">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> No tenés mensualidades pendientes de pago.
              </div>
            )}
            {standing === "bonificado" && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center gap-2 text-sm text-foreground">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> Tu plan está bonificado al 100 %: no tenés nada que pagar.
              </div>
            )}
          </section>

          <ProximosMesesSection
            rows={upcoming.rows}
            readOnly={readOnly}
            payingKey={payingId}
            highlightSubId={highlightSubId}
            formatPrice={formatPrice}
            onPay={payUpcoming}
            onMore={() => setUpcomingCount((n) => n + UPCOMING_STEP)}
          />

          {/* ──────── Active Plans ──────── */}
          {activeSubs.length > 0 ? (
            <div className="space-y-4">
              {[currentSubs, futureSubs].map((plans, index) => {
                if (!plans.length) return null;
                const scheduled = index === 1;
                const cards = plans.map((sub) => {
                const effectiveStatus = getEffectiveStatus(sub);
                const config = statusConfig[effectiveStatus] || statusConfig.registro_historico;
                const daysRemaining = sub.fecha_fin
                  ? Math.max(0, Math.ceil((new Date(sub.fecha_fin + "T23:59:59").getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
                  : 0;

                return (
                  <div key={sub.id} id={`plan-${sub.id}`} className="scroll-mt-4 rounded-xl border border-primary/30 bg-card/80 backdrop-blur-sm p-4 space-y-3 shadow-lg shadow-black/20">
                    {/* ── Compact header ── */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-heading font-bold text-foreground leading-tight truncate">
                          {sub.plan?.nombre || "Plan"}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-medium rounded-full px-2 py-0.5 border ${config.badgeClass}`}>
                            {config.icon}
                            {config.label}
                          </span>
                          {sub.fecha_fin && (
                            <span className="text-[11px] text-muted-foreground">
                              Vence {formatDate(sub.fecha_fin)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end shrink-0">
                        <span className="text-xs font-semibold gold-text-gradient">
                          {formatPrice(sub.precio_final ?? sub.precio_base ?? sub.plan?.precio ?? 0)}
                        </span>
                        <span className="text-[11px] text-muted-foreground mt-0.5">
                          {scheduled && sub.fecha_inicio
                            ? "Desde " + formatDate(sub.fecha_inicio)
                            : daysRemaining + (daysRemaining === 1 ? " día" : " días")}
                        </span>
                        {hasRealAutoCharge(sub) && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-medium text-primary bg-primary/10 border border-primary/20 rounded-full px-1.5 py-0.5 mt-1">
                            <RefreshCw className="w-2 h-2" />
                            Auto
                          </span>
                        )}
                        {hasPendingAutoChargeAuth(sub) && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-medium text-yellow-500 bg-yellow-500/10 border border-yellow-500/30 rounded-full px-1.5 py-0.5 mt-1">
                            <AlertTriangle className="w-2 h-2" />
                            Autoriz.
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Prominent CTA + renewal shortcut. `renewalWindow` flag is returned to hide the tile-grid Renovar duplicate */}
                    {(() => {
                      const goToCheckout = (skipPlanPicker = false) => goToCheckoutFor(sub, skipPlanPicker);

                      if (
                        effectiveStatus === "pendiente" ||
                        effectiveStatus === "pago_pendiente" ||
                        effectiveStatus === "acceso_pausado" ||
                        effectiveStatus === "vencida"
                      ) {
                        // Mensualidad: misma decisión que "Pendientes de pago" (saldo canónico, mismo período, sin renovar).
                        if (isMensualidad(sub) && (sub.fecha_inicio ?? "").substring(0, 10) > hoyAR) {
                          return (
                            <p className="text-xs text-muted-foreground">
                              Empieza el {formatDate(sub.fecha_inicio)}.{" "}
                              <button type="button" className="underline text-foreground" onClick={() => document.getElementById("proximos-meses")?.scrollIntoView({ behavior: "smooth" })}>
                                Se paga en Próximos meses
                              </button>
                            </p>
                          );
                        }
                        if (isMensualidad(sub)) return renderDebtAction(sub, rowFor(sub.id), "Pagar este plan");
                        // Programas y clases sueltas: solo se continúa el pago de este mismo contrato, si sigue vigente.
                        const vigente = !!sub.fecha_fin && sub.fecha_fin.substring(0, 10) >= hoyAR;
                        if (effectiveStatus === "pendiente" && vigente && !readOnly) {
                          return (
                            <Button variant="gold" size="lg" className="w-full shadow-lg" onClick={() => goToCheckout(true)}>
                              Pagar este plan
                            </Button>
                          );
                        }
                        return whatsappButton("Coordinar el pago por WhatsApp");
                      }

                      if (effectiveStatus === "pendiente_verificacion") {
                        return (
                          <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 px-3 py-2">
                            <p className="text-[11px] text-foreground">
                              <strong>Pago en verificación.</strong> Te avisamos cuando quede acreditado.
                            </p>
                          </div>
                        );
                      }

                      if (effectiveStatus !== "activa" || !sub.fecha_fin) return null;
                      if (sub.plan?.categoria === "pausa" || bajaProg) return null;
                      const dLeft = daysUntil(sub.fecha_fin);
                      if (dLeft === null || dLeft < 0 || dLeft > EARLY_RENEWAL_WINDOW_DAYS) return null;
                      // El mes siguiente de esta actividad ya está en «Próximos meses»: una sola acción, sin renovar otro plan encima.
                      const nextRow = upcoming.rows.find((r) => r.activity === activityKey(sub) || (r.subId && subscriptions.some((s) => s.id === r.subId && s.plan?.categoria === "pausa")));
                      if (isMensualidad(sub) && nextRow && (nextRow.kind === "existente" || !hasRealAutoCharge(sub))) return null;
                      const startEarlyRenewal = () => goToCheckout(false);
                      return hasRealAutoCharge(sub) ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="gold" size="lg" className="w-full shadow-lg">
                              <RefreshCw className="w-4 h-4 mr-2" />
                              Renovar ahora
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent className="bg-card border-border">
                            <AlertDialogHeader>
                              <AlertDialogTitle>Desactivar renovación automática</AlertDialogTitle>
                              <AlertDialogDescription>
                                Tenés la renovación automática activada. Si pagás ahora, vamos a desactivarla
                                para evitar un doble cobro. Podés reactivarla más adelante desde acá.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction onClick={startEarlyRenewal}>Entendido, renovar</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ) : (
                        <Button variant="gold" size="lg" className="w-full shadow-lg" onClick={startEarlyRenewal}>
                          <RefreshCw className="w-4 h-4 mr-2" />
                          Renovar ahora — vence en {dLeft === 0 ? "<1 día" : `${dLeft} d`}
                        </Button>
                      );
                    })()}

                    {/* ── Más opciones (collapsible) ── */}
                    <Collapsible open={expandedIds.has(sub.id)} onOpenChange={() => toggleExpanded(sub.id)}>
                      <CollapsibleTrigger asChild>
                        <button
                          type="button"
                          className="w-full flex items-center justify-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors py-1"
                        >
                          {expandedIds.has(sub.id) ? "Ocultar opciones" : "Más opciones"}
                          <ChevronDown className={`w-3 h-3 transition-transform ${expandedIds.has(sub.id) ? "rotate-180" : ""}`} />
                        </button>
                      </CollapsibleTrigger>

                      <CollapsibleContent className="space-y-3 pt-1 data-[state=open]:animate-fade-in">
                        {/* Discount breakdown / monto */}
                        <div className="space-y-1.5 text-sm rounded-lg bg-muted/20 px-3 py-2.5">
                          {sub.descuento && sub.precio_base != null ? (
                            <>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground text-xs">Valor original</span>
                                <span className="font-mono text-muted-foreground line-through text-xs">{formatPrice(sub.precio_base)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-emerald-400 text-xs">
                                  {sub.descuento.nombre} ({sub.descuento.tipo === "fijo" ? `$${sub.descuento.valor}` : `${sub.descuento.valor}%`})
                                </span>
                                <span className="text-emerald-400 font-mono text-xs">
                                  -{formatPrice(sub.precio_base - (sub.precio_final ?? sub.precio_base))}
                                </span>
                              </div>
                              <div className="flex justify-between border-t border-border/50 pt-1.5">
                                <span className="text-muted-foreground font-medium text-xs">Total</span>
                                <span className="font-semibold gold-text-gradient text-sm">{formatPrice(sub.precio_final ?? sub.precio_base)}</span>
                              </div>
                            </>
                          ) : (
                            <div className="flex justify-between">
                              <span className="text-muted-foreground text-xs">Monto</span>
                              <span className="font-semibold gold-text-gradient text-sm">{formatPrice(sub.precio_final ?? sub.precio_base ?? sub.plan?.precio ?? 0)}</span>
                            </div>
                          )}
                        </div>

                        {bajaProg ? (
                          <p className="rounded-lg border border-border bg-card/50 px-3 py-2.5 text-xs text-muted-foreground">
                            Tu baja de la escuela ya está aprobada: este plan sigue vigente hasta el {bajaProg.hasta} inclusive, sin renovación ni nuevos cobros.
                          </p>
                        ) : (<>
                        {/* Título gestionar */}
                        <p className="text-[10px] font-heading font-semibold uppercase tracking-wider text-muted-foreground pt-1">
                          Gestionar plan
                        </p>

                        {/* Auto-renovación row (compacta, ancho completo) */}
                        {(() => {
                          const autoEligible = !!sub.plan?.permite_auto_cobro && sub.plan?.frecuencia === "mensual";
                          const subtitleEligible = hasRealAutoCharge(sub)
                            ? `Próximo cobro ${formatPrice(sub.precio_final ?? sub.precio_base ?? sub.plan?.precio ?? 0)} · ${formatDate(sub.fecha_fin)}`
                            : hasPendingAutoChargeAuth(sub)
                              ? "Falta completar la autorización en Mercado Pago"
                              : "Activala para que Mercado Pago renueve sola";
                          const subtitle = autoEligible ? subtitleEligible : "Este plan no admite renovación automática";
                          return (
                            <div className={`flex items-center justify-between rounded-lg border px-3 py-2.5 ${hasRealAutoCharge(sub) ? "border-primary/30 bg-primary/5" : "border-border bg-card/50"}`}>
                              <div className="flex items-center gap-2 min-w-0">
                                <RefreshCw className={`w-4 h-4 shrink-0 ${hasRealAutoCharge(sub) ? "text-primary" : "text-muted-foreground"}`} />
                                <div className="flex flex-col min-w-0">
                                  <span className="text-xs font-medium text-foreground">Renovación automática</span>
                                  <span className="text-[10px] text-muted-foreground truncate">{subtitle}</span>
                                </div>
                              </div>
                              {hasRealAutoCharge(sub) ? (
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <button type="button" disabled={togglingId === sub.id || readOnly} className="shrink-0" aria-label="Desactivar renovación automática">
                                      <Switch checked onCheckedChange={() => {}} className="pointer-events-none" />
                                    </button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent className="bg-card border-border">
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>¿Desactivar la renovación automática?</AlertDialogTitle>
                                      <AlertDialogDescription>
                                        Tu plan sigue activo hasta el {formatDate(sub.fecha_fin)}, pero no se renovará solo.
                                        Vas a tener que pagar manualmente la próxima cuota.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>Volver</AlertDialogCancel>
                                      <AlertDialogAction onClick={() => handleToggleRenovacion(sub)}>Sí, desactivar</AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              ) : (
                                <Switch
                                  checked={false}
                                  onCheckedChange={() => handleToggleRenovacion(sub)}
                                  disabled={!autoEligible || togglingId === sub.id || readOnly}
                                />
                              )}
                            </div>
                          );
                        })()}

                        {/* Grid 2x2 de acciones destacadas */}
                        <div className="grid grid-cols-2 gap-2">
                          {/* Cambiar de plan */}
                          {(effectiveStatus === "activa" || effectiveStatus === "pendiente_verificacion") && sub.fecha_inicio && sub.fecha_fin ? (
                            <button
                              type="button"
                              onClick={() => setScopeDialogSub(sub)}
                              disabled={readOnly}
                              className="group flex flex-col items-start gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/5 hover:bg-cyan-500/10 transition-colors p-3 text-left disabled:opacity-50"
                            >
                              <ArrowRightLeft className="w-5 h-5 text-cyan-400" />
                              <span className="text-sm font-heading font-semibold text-foreground">Cambiar de plan</span>
                              <span className="text-[10px] text-muted-foreground leading-tight">Otro monto o duración</span>
                            </button>
                          ) : (
                            <div className="flex flex-col items-start gap-1 rounded-xl border border-border/50 bg-muted/10 p-3 opacity-40">
                              <ArrowRightLeft className="w-5 h-5 text-muted-foreground" />
                              <span className="text-sm font-heading font-semibold text-muted-foreground">Cambiar de plan</span>
                              <span className="text-[10px] text-muted-foreground leading-tight">Disponible con plan activo</span>
                            </div>
                          )}

                          {/* Pausar → ofrecer plan reducido */}
                          {sub.plan?.categoria !== "pausa" ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (readOnly) return;
                                if (alumno?.id) localStorage.setItem("registro_alumno_id", alumno.id);
                                clearEarlyRenewal();
                                navigate("/planes?categoria=pausa&returnTo=/alumno/pagos");
                              }}
                              disabled={readOnly}
                              className="group flex flex-col items-start gap-1 rounded-xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 transition-colors p-3 text-left disabled:opacity-50"
                            >
                              <Pause className="w-5 h-5 text-amber-400" />
                              <span className="text-sm font-heading font-semibold text-foreground">Pausar</span>
                              <span className="text-[10px] text-muted-foreground leading-tight">Te ofrecemos un plan reducido</span>
                            </button>
                          ) : (
                            <div className="flex flex-col items-start gap-1 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                              <Pause className="w-5 h-5 text-amber-400" />
                              <span className="text-sm font-heading font-semibold text-foreground">En pausa</span>
                              <span className="text-[10px] text-muted-foreground leading-tight">Volvés cuando termine</span>
                            </div>
                          )}

                          {/* Dar de baja */}
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <button
                                type="button"
                                disabled={readOnly}
                                className="col-span-2 group flex flex-col items-start gap-1 rounded-xl border border-destructive/30 bg-destructive/5 hover:bg-destructive/10 transition-colors p-3 text-left disabled:opacity-50"
                              >
                                <Ban className="w-5 h-5 text-destructive" />
                                <span className="text-sm font-heading font-semibold text-destructive">Dar de baja este plan</span>
                                <span className="text-[10px] text-muted-foreground leading-tight">Acceso vigente hasta {formatDate(sub.fecha_fin)}</span>
                              </button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="bg-card border-border">
                              <AlertDialogHeader>
                                <AlertDialogTitle className="text-foreground">¿Cancelar "{sub.plan?.nombre}"?</AlertDialogTitle>
                                <AlertDialogDescription asChild>
                                  <div className="space-y-3 text-sm">
                                    <p className="text-foreground">
                                      Tu acceso a este plan continuará disponible hasta el <span className="font-semibold">{formatDate(sub.fecha_fin)}</span>.
                                    </p>
                                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-1.5">
                                      <p className="text-xs font-semibold text-amber-500 uppercase tracking-wider">Importante</p>
                                      <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
                                        <li>El pago realizado no se reintegra ni se acredita como saldo.</li>
                                        <li>Se desactiva la renovación automática.</li>
                                        <li>Podés volver a contratar este u otro plan cuando quieras.</li>
                                      </ul>
                                    </div>
                                    {activeSubs.length > 1 && (
                                      <p className="text-xs text-muted-foreground">Tus otros planes activos no se verán afectados.</p>
                                    )}
                                  </div>
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel className="border-border">Volver</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleCancelSubscription(sub)}
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  disabled={cancellingId === sub.id}
                                >
                                  {cancellingId === sub.id ? "Cancelando..." : "Sí, cancelar"}
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                        </>)}

                        {facturasBySub[sub.id] && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full"
                            disabled={downloadingFacturaId === facturasBySub[sub.id].id}
                            onClick={() => handleDownloadFactura(facturasBySub[sub.id].id)}
                          >
                            {downloadingFacturaId === facturasBySub[sub.id].id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                            ) : (
                              <Download className="w-3.5 h-3.5 mr-1.5" />
                            )}
                            Descargar factura{facturasBySub[sub.id].numero_comprobante ? ` ${facturasBySub[sub.id].numero_comprobante}` : ""}
                          </Button>
                        )}
                      </CollapsibleContent>
                    </Collapsible>
                  </div>
                );
                });
                // La cuota ya tiene su fila y su acción de pago en Próximos meses.
                // Conservar los controles de gestión sin presentarla como otro plan vigente.
                if (scheduled) return (
                  <details key="future" className="space-y-3" open={plans.some(s => expandedIds.has(s.id) || !upcoming.rows.some(r => r.subId === s.id)) || undefined}>
                    <summary className="cursor-pointer py-2 text-sm font-medium text-muted-foreground">
                      Gestionar planes futuros ({plans.length})
                    </summary>
                    {cards}
                  </details>
                );
                return (
                  <section key="current" className="space-y-4">
                    <h2 className="text-sm font-heading font-semibold uppercase tracking-wider text-muted-foreground">
                      Planes activos ({plans.length})
                    </h2>
                    {cards}
                  </section>
                );
              })}

              {/* Add another plan */}
              {!readOnly && !bajaProg && (
                <Button variant="gold-outline" className="w-full" onClick={handleChangePlan}>
                  <Plus className="w-4 h-4 mr-2" />
                  Contratar otro plan o servicio
                </Button>
              )}
            </div>
          ) : actionNotice?.offerPlans ? null : (
            <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-6 text-center space-y-3 shadow-lg shadow-black/20">
              <CreditCard className="w-10 h-10 text-muted-foreground mx-auto" />
              <p className="text-sm text-foreground font-medium">Hoy no tenés un plan vigente.</p>
              <p className="text-xs text-muted-foreground">
                Por eso no hay nada para cambiar, pausar ni renovar. Si querés entrenar, elegí un plan: antes de pagar vas a ver el precio y el período.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {!readOnly && (
                  <Button variant="gold" size="sm" onClick={handleChangePlan}>
                    Ver planes disponibles
                  </Button>
                )}
                <Button variant="outline" size="sm" asChild>
                  <a href={INSTITUTIONAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>
                </Button>
              </div>
            </div>
          )}

          {/* ──────── Solicitud de baja ──────── */}
          {alumno && (bajaProg ? (
            <div role="status" className="rounded-xl border border-border bg-card/60 p-4 space-y-2">
              <p className="text-sm font-medium text-foreground">{bajaAvisoAlumno(bajaProg).title}</p>
              <p className="text-xs text-muted-foreground">{bajaAvisoAlumno(bajaProg).body}</p>
              <Button variant="outline" size="sm" asChild>
                <a href={INSTITUTIONAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Consultar por WhatsApp</a>
              </Button>
            </div>
          ) : pendingBaja ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-sm font-medium">
                <AlertTriangle className="w-4 h-4" /> Tu solicitud de baja está en revisión
              </div>
              <p className="text-xs text-muted-foreground">
                Administración la va a revisar y se contactará con vos. Mientras tanto tus planes siguen activos.
              </p>
              {/* Las solicitudes de meses anteriores se revisan desde Administración antes de ofrecer una pausa. */}
              {!readOnly && mostrarPausaEnBajaEnRevision(pendingBaja.created_at, hoyAR) && <PausaAlternativaPendiente alumnoId={alumno.id} />}
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  const { error } = await supabase.rpc("cancelar_solicitud_baja", { p_solicitud_id: pendingBaja.id });
                  if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
                  toast({ title: "Solicitud cancelada" });
                  setPendingBaja(null);
                }}
              >
                Cancelar solicitud
              </Button>
            </div>
          ) : !readOnly && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setBajaDialogOpen(true)}
                className="text-xs text-muted-foreground hover:text-destructive underline underline-offset-4 transition-colors"
              >
                Solicitar baja de la escuela
              </button>
            </div>
          ))}



          {/* ──────── Payment History (collapsed by default) ──────── */}
          <Collapsible open={historyOpen} onOpenChange={setHistoryOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="w-full flex items-center justify-between gap-2 rounded-xl border border-border bg-card/60 hover:bg-card/80 transition-colors px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs font-heading font-semibold uppercase tracking-wider text-foreground">
                    Historial de pagos
                  </span>
                  {historicSubs.length > 0 && (
                    <span className="text-[10px] text-muted-foreground">({historicSubs.length})</span>
                  )}
                </div>
                <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${historyOpen ? "rotate-180" : ""}`} />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-2 space-y-2">
              <p className="px-1 text-xs text-muted-foreground">Los importes corresponden a cada plan. Consultá el saldo de tus mensualidades arriba.</p>
              {historicSubs.length === 0 && activeSubs.length === 0 ? (
                <div className="rounded-xl border border-border bg-card/80 p-6 text-center">
                  <p className="text-sm text-muted-foreground">No hay pagos registrados.</p>
                </div>
              ) : historicSubs.length === 0 ? (
                <div className="rounded-xl border border-border bg-card/60 p-4 text-center">
                  <p className="text-xs text-muted-foreground">Sin pagos anteriores.</p>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm divide-y divide-border/60 overflow-hidden shadow-lg shadow-black/10">
                  {historicSubs.map((sub) => {
                    const effectiveStatus = getEffectiveStatus(sub);
                    const config = statusConfig[effectiveStatus] || statusConfig.registro_historico;
                    const monto = sub.precio_final ?? sub.precio_base ?? sub.plan?.precio ?? 0;
                    const factura = facturasBySub[sub.id];
                    return (
                      <div key={sub.id} className="flex items-center gap-3 px-3 py-2.5">
                        <span className={`shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-full border ${config.badgeClass}`} title={config.label}>
                          {config.icon}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground truncate">{sub.plan?.nombre || "Plan"}</span>
                            <span className="text-xs text-foreground shrink-0">{formatPrice(monto)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-muted-foreground truncate">
                              {config.label} · {formatDate(sub.created_at)}
                            </span>
                            {factura && (
                              <button
                                type="button"
                                disabled={downloadingFacturaId === factura.id}
                                onClick={() => handleDownloadFactura(factura.id)}
                                className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 shrink-0"
                                title={`Descargar factura${factura.numero_comprobante ? ` ${factura.numero_comprobante}` : ""}`}
                              >
                                {downloadingFacturaId === factura.id ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Download className="w-3 h-3" />
                                )}
                                Factura
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CollapsibleContent>
          </Collapsible>
        </div>
      </main>


      {/* Change plan drawer */}
      {changePlanSub && alumno && (
        <ChangePlanDrawer
          open={!!changePlanSub}
          onOpenChange={(open) => { if (!open) setChangePlanSub(null); }}
          currentSubscription={{
            id: changePlanSub.id,
            plan_id: changePlanSub.plan_id,
            plan_nombre: changePlanSub.plan?.nombre || "Plan",
            plan_precio: changePlanSub.plan?.precio || 0,
            fecha_inicio: changePlanSub.fecha_inicio,
            fecha_fin: changePlanSub.fecha_fin,
            precio_final: changePlanSub.precio_final,
            precio_base: changePlanSub.precio_base,
          }}
          alumnoId={alumno.id}
          onPlanChanged={() => window.location.reload()}
        />
      )}

      {/* Scope dialog: este período vs próximo período */}
      {scopeDialogSub && (
        <ChangePlanScopeDialog
          open={!!scopeDialogSub}
          onOpenChange={(open) => { if (!open) setScopeDialogSub(null); }}
          currentPlanName={scopeDialogSub.plan?.nombre}
          currentFechaFin={scopeDialogSub.fecha_fin}
          onSelectScope={(scope) => {
            const sub = scopeDialogSub;
            setScopeDialogSub(null);
            if (!sub) return;
            if (scope === "actual") {
              // Aseguramos que no quede contexto de "próximo período" de un intento previo
              clearEarlyRenewal();
              localStorage.removeItem("upgrade_from_sub_id");
              localStorage.removeItem("upgrade_preselect_plan_id");
              setChangePlanSub(sub);

            } else {
              // Próximo período: pagar adelantado eligiendo el nuevo plan
              localStorage.removeItem("upgrade_from_sub_id");
              localStorage.removeItem("upgrade_preselect_plan_id");

              if (sub.fecha_fin) {
                setEarlyRenewal({
                  subId: sub.id,
                  planId: sub.plan_id,
                  fechaFin: sub.fecha_fin,
                  autoRenovacion: hasRealAutoCharge(sub),
                });
              }
              if (alumno?.id) localStorage.setItem("registro_alumno_id", alumno.id);
              // No preseleccionamos plan: el alumno elige cuál
              localStorage.removeItem("alumno_preselect_plan_id");
              navigate("/planes?returnTo=/alumno/pagos");
            }
          }}
        />
      )}

      {alumno && (
        <RequestBajaDialog
          open={bajaDialogOpen}
          onOpenChange={setBajaDialogOpen}
          alumnoId={alumno.id}
          onSubmitted={() => {
            // recargar pending
            supabase
              .from("bajas_solicitudes")
              .select("*")
              .eq("alumno_id", alumno.id)
              .in("estado", ["solicitada", "programada"])
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle()
              .then(({ data }) => setPendingBaja(data ?? null));
          }}
        />
      )}

      <BottomNav />
    </div>
  );
};

export default StudentPayments;
