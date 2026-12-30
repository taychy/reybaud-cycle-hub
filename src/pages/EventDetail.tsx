import MaratonaEditorialLanding from "@/components/event/MaratonaEditorialLanding";
import { useEffect, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Ruler,
  Send,
  Gauge,
  Heart,
  MapPin,
  Users,
  CheckCircle,
  XCircle,
  Mountain,
  Moon,
  Sun,
  Shield,
  ExternalLink,
  MessageCircle,
  FileText,
  CreditCard,
  AlertCircle,
  Loader2,
  Banknote,
  Share2,
  ArrowDown,
  ChevronDown,
} from "lucide-react";

import EventRankings from "@/components/EventRankings";
import EventInclusions, { toItems } from "@/components/EventInclusions";
import { extractReglamento } from "@/lib/eventReglamentoDefaults";
import BottomNav from "@/components/BottomNav";
import { formatPrice } from "@/lib/currency";
import { getEventPriceDisplay } from "@/lib/eventPricing";
import { useAlumnoSession } from "@/hooks/useAlumnoSession";
import { useStudentDiscounts } from "@/hooks/useStudentDiscounts";
import { useEventFavorites } from "@/hooks/useEventFavorites";
import ReservationDrawer from "@/components/reservation/ReservationDrawer";
import { GuestReservationDrawer } from "@/components/reservation/GuestReservationDrawer";
import ReservationStatusCard from "@/components/reservation/ReservationStatusCard";
import StudentChangePackageDrawer from "@/components/reservation/StudentChangePackageDrawer";
import ReservationHelpFooter from "@/components/reservation/ReservationHelpFooter";
import EventAnnouncementsSection from "@/components/reservation/EventAnnouncements";
import EventReglamentoSection from "@/components/event/EventReglamentoSection";
import EventPriceBanner from "@/components/event/EventPriceBanner";
import EventPaymentPlansPublic from "@/components/event/EventPaymentPlansPublic";
import { eventTypeBadgeLabel, getSpecialJornada } from "@/lib/specialJornada";
import EventInquiryCtas, { packageWhatsAppUrl, parseInquiryCtas } from "@/components/event/EventInquiryCtas";
import EventBenefitSection from "@/components/benefits/EventBenefitSection";
import EventPackagesDrawer from "@/components/event/EventPackagesDrawer";
import EventRoadbook from "@/components/reservation/EventRoadbook";
import EventPromoBanner from "@/components/event/EventPromoBanner";
import { useEventPromo } from "@/hooks/useEventPromo";
import type { Tables } from "@/integrations/supabase/types";
import { logEventResultSubmission } from "@/lib/logEventResultSubmission";
import { resolveEventHero } from "@/lib/eventHero";
import EventHeroMedia from "@/components/event/EventHeroMedia";
import AlpineEditorialHero from "@/components/event/AlpineEditorialHero";
import EventPremiumLanding, { getPremiumLanding } from "@/components/event/EventPremiumLanding";
import { parsePaymentPolicy } from "@/lib/eventPaymentPolicy";
import EventPaymentPolicyNotice from "@/components/event/EventPaymentPolicyNotice";
import { resolveEventPublicAudience } from "@/lib/eventPublicAudience";
import { isEventDateTbd, DATES_TBD_LABEL } from "@/lib/eventDates";
import { premiumDateSummary } from "@/lib/premiumEventSummary";
import { eventRescheduledPresentation } from "@/lib/eventRescheduledPresentation";
import { isSanLuisEvent, sanLuisCamps } from "@/lib/sanLuisPreRegistration";
import { shouldOpenAssistedCheckout } from "@/lib/tripAssistedSale";
import { isContactEvent } from "@/lib/contactEvent";
import ContactEventBooking from "@/components/event/ContactEventBooking";

type Alumno = Tables<"alumnos">;

interface Event {
  id: string;
  title: string;
  description: string | null;
  short_description: string | null;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  type: string;
  is_active: boolean;
  visible_to_students: boolean;
  price: number | null;
  currency: string;
  location: string | null;
  max_capacity: number | null;
  spots_taken: number;
  duration_days: number | null;
  duration_nights: number | null;
  level: string | null;
  image_url: string | null;
  metadata: any;
  precio_aviso_texto?: string | null;
  precio_aviso_tipo?: string | null;
  precio_aviso_hasta?: string | null;
  precio_aviso_activo?: boolean | null;
  permite_cambio_paquete_alumno?: boolean | null;
  dias_limite_cambio_alumno?: number | null;
  estado_publicacion?: string | null;
  waitlist_habilitada?: boolean | null;
}

interface Reservation {
  id: string;
  estado: string;
  reservation_status: string;
  payment_status: string;
  metodo_pago: string;
  monto: number | null;
  moneda: string;
  notas: string | null;
  admin_notes: string | null;
  participant_notes: string | null;
  amount_total: number | null;
  amount_paid: number;
  balance_due: number | null;
  price_snapshot: number | null;
  currency_snapshot: string | null;
  next_due_date: string | null;
  confirmed_at: string | null;
  checkin_at: string | null;
  event_participant_id: string | null;
  package_id: string | null;
  created_at: string;
  updated_at: string;
}

const typeLabels: Record<string, string> = {
  record_hora: "Record de la Hora",
  camp: "Camp",
  carrera: "Carrera",
  otro: "Evento",
  viaje: "Viaje",
};

const typeBadgeColors: Record<string, string> = {
  camp: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  viaje: "bg-violet-500/20 text-violet-400 border-violet-500/30",
  carrera: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  record_hora: "bg-sky-500/20 text-sky-400 border-sky-500/30",
  otro: "bg-muted text-muted-foreground border-border",
};

const placeholderImages: Record<string, string> = {
  camp: "https://images.unsplash.com/photo-1534787238916-9ba6764efd4f?w=800&q=80",
  viaje: "https://images.unsplash.com/photo-1534787238916-9ba6764efd4f?w=800&q=80",
  carrera: "https://images.unsplash.com/photo-1517649763962-0c623066013b?w=800&q=80",
  record_hora: "https://images.unsplash.com/photo-1517649763962-0c623066013b?w=800&q=80",
  otro: "https://images.unsplash.com/photo-1541625602330-2277a4c46182?w=800&q=80",
};

const RIMINI_2027_ID = "4c37ae21-fa91-415c-aede-4b0b5240b424";

function RiminiIntro({ event, dateLabel }: { event: Event; dateLabel: string }) {
  return (
    <header className="pt-5 space-y-3">
      <div className="flex items-center gap-2 text-primary">
        <span aria-hidden="true" className="w-7 h-0.5 bg-primary" />
        <p className="font-heading uppercase text-xs tracking-[0.16em]">Emilia-Romagna · Italia</p>
      </div>
      <h1 className="font-heading text-[2.5rem] sm:text-6xl font-bold leading-none tracking-tight">
        Rímini <span className="text-primary">2027</span>
      </h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm font-medium">
        <span className="inline-flex items-center gap-2">
          <CalendarDays aria-hidden="true" className="w-4 h-4 shrink-0 text-primary" />
          {dateLabel}
        </span>
        {event.start_time && <span>{event.start_time.slice(0, 5)} hs</span>}
      </div>
      <p className="text-sm sm:text-base leading-relaxed text-foreground/90">
        Salí en bici desde el Adriático, cruzá a San Marino y subí el Monte Carpegna con el equipo Reybaud. Volvé cada
        día al mismo Bike Hotel en Rímini.
      </p>
    </header>
  );
}

const EventDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { alumno, isImpersonating, loading: sessionLoading, error: sessionError } = useAlumnoSession();
  // Only a confirmed empty lookup enables the visitor layout for a signed-in student.
  const [riminiLookup, setRiminiLookup] = useState<{ student: string; empty: boolean } | null>(null);
  const { isFavorite, toggleFavorite } = useEventFavorites(alumno?.id || null);
  const { applyDiscount } = useStudentDiscounts(alumno?.id || null);
  const { promo, code: promoCode, redeem: redeemPromo } = useEventPromo(id);

  // Auto-canje una vez por sesión cuando el alumno abre el evento con un código válido.
  useEffect(() => {
    if (!alumno?.id || !id || !promo?.ok || !promoCode) return;
    const flagKey = `promo-redeemed:${id}:${promoCode.toUpperCase()}:${alumno.id}`;
    if (sessionStorage.getItem(flagKey)) return;
    (async () => {
      const res = await redeemPromo(alumno.id);
      if (res?.ok) sessionStorage.setItem(flagKey, "1");
    })();
  }, [alumno?.id, id, promo?.ok, promoCode, redeemPromo]);

  const eventUrl = `https://reybaud-app.com/eventos/${id}`;

  const handleShare = async () => {
    const shareData = {
      title: eventRescheduledPresentation(event?.id)?.title || event?.title || "Evento Ciclismo Reybaud",
      text: `Mirá este evento de Ciclismo Reybaud: ${eventRescheduledPresentation(event?.id)?.title || event?.title}`,
      url: eventUrl,
    };
    try {
      if (navigator.share && navigator.canShare?.(shareData)) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(eventUrl);
        toast({ title: "Link copiado", description: "Ya podés compartirlo por WhatsApp o mail." });
      }
    } catch {
      // User cancelled or share failed silently.
    }
  };

  // Smart back: respect history when available, fallback to events list.
  const handleBack = () => {
    // If user navigated within the app (history > 1 entry), go back so the
    // events tab/filter (Mis eventos, Favoritos, etc.) is preserved.
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(alumno ? "/alumno/eventos" : "/eventos");
    }
  };

  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasSession, setHasSession] = useState(true);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setHasSession(!!data.session));
  }, []);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [showReservationDrawer, setShowReservationDrawer] = useState(false);
  // Paquete elegido en "Ver precios y paquetes": se conserva durante la sesión de la página
  const [chosenPackageId, setChosenPackageId] = useState<string | null>(null);
  const [showGuestDrawer, setShowGuestDrawer] = useState(false);
  const [showChangePackage, setShowChangePackage] = useState(false);
  const [packagesMinPrice, setPackagesMinPrice] = useState<number | null>(null);
  const [packagesCurrency, setPackagesCurrency] = useState<string | null>(null);
  const [packagesCount, setPackagesCount] = useState<number>(0);

  // Result state
  const [existingResult, setExistingResult] = useState<{
    id: string;
    distance_km: number | null;
    avg_speed_kmh: number | null;
    notes: string | null;
  } | null>(null);
  const [showResultForm, setShowResultForm] = useState(false);
  const [resultDistance, setResultDistance] = useState("");
  const [resultSpeed, setResultSpeed] = useState("");
  const [resultNotes, setResultNotes] = useState("");
  const [submittingResult, setSubmittingResult] = useState(false);
  const [participantResult, setParticipantResult] = useState<{
    id: string;
    time_value: number | null;
    participant_comment: string | null;
    status?: string | null;
    checked_in_at?: string | null;
    results_updated_at?: string | null;
  } | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  useEffect(() => {
    if (!id) return;
    supabase
      .from("events")
      .select("*")
      .eq("id", id)
      .maybeSingle()
      .then(async ({ data }) => {
        if (data && isSanLuisEvent(id) && (data.metadata as any)?.assisted_sale?.enabled === true) {
          // Keep the established detail for an existing, server-verified owner.
          // Visitors and new bookings still use the controlled public checkout.
          const { data: ownAlumno, error: identityError } = await supabase.rpc("current_alumno_id");
          const { data: ownReservation } =
            ownAlumno && !identityError
              ? await supabase
                  .from("event_reservations")
                  .select("id")
                  .eq("event_id", id)
                  .eq("alumno_id", ownAlumno)
                  .maybeSingle()
              : { data: null };
          if (shouldOpenAssistedCheckout(ownReservation?.id)) {
            navigate(`/san-luis-2027?camp=${id === sanLuisCamps.mini.id ? "mini" : "full"}#inscripcion`, {
              replace: true,
            });
            return;
          }
        }
        if (data) setEvent(data as unknown as Event);
        setLoading(false);
      });
    (async () => {
      const { data } = await supabase
        .from("event_packages")
        .select("id, precio, currency")
        .eq("event_id", id)
        .eq("activo", true);
      const rows = (data as any[]) || [];
      const { fetchPriceStages, resolveActivePrice } = await import("@/lib/priceStages");
      const stagesMap = await fetchPriceStages(rows.map((p) => p.id));
      const prices = rows
        .map((p) => resolveActivePrice(Number(p.precio) || 0, p.currency || "ARS", stagesMap[p.id]).precio)
        .filter((n) => n > 0);
      setPackagesCount(prices.length);
      const currencies = [...new Set(rows.map((p) => p.currency))];
      setPackagesCurrency(currencies.length === 1 ? currencies[0] : null);
      setPackagesMinPrice(prices.length ? Math.min(...prices) : null);
    })();
  }, [id]);

  useEffect(() => {
    if (!loading && window.location.hash === "#precios") {
      window.setTimeout(
        () => document.getElementById("precios")?.scrollIntoView({ behavior: "smooth", block: "start" }),
        250,
      );
    }
  }, [loading, packagesCount]);

  const loadReservation = useCallback(async () => {
    if (!id || !alumno) return;
    const { data, error } = await supabase
      .from("event_reservations")
      .select("*")
      .eq("event_id", id)
      .eq("alumno_id", alumno.id)
      .maybeSingle();
    if (data) setReservation(data as unknown as Reservation);
    if (id === RIMINI_2027_ID) setRiminiLookup({ student: alumno.id, empty: !error && !data });
  }, [id, alumno]);

  useEffect(() => {
    if (!id || !alumno) return;
    loadReservation();
    loadResult(id, alumno.id);
  }, [id, alumno, loadReservation]);

  // Load participant result via secure edge function (by reservation when logged in)
  // Defensive: only set if participant.event_id matches the current event id, to prevent
  // ever showing a result that belongs to another Record event.
  const loadParticipantByReservation = useCallback(async (reservationId: string, currentEventId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke("get-event-participant-by-token", {
        body: { action: "get_by_reservation", reservation_id: reservationId },
      });
      if (error) return;
      const p = data?.participant;
      if (p && p.event_id && p.event_id === currentEventId) {
        setParticipantResult(p);
      } else {
        setParticipantResult(null);
      }
    } catch {
      /* noop */
    }
  }, []);

  useEffect(() => {
    if (!event || !alumno) return;
    if (event.type !== "record_hora") return;
    if (!reservation?.id) return;
    loadParticipantByReservation(reservation.id, event.id);
  }, [event, alumno, reservation?.id, loadParticipantByReservation]);

  const loadResult = async (eventId: string, alumnoId: string) => {
    const { data } = await supabase
      .from("event_results")
      .select("id, distance_km, avg_speed_kmh, notes")
      .eq("event_id", eventId)
      .eq("alumno_id", alumnoId)
      .maybeSingle();
    if (data) {
      setExistingResult(data as any);
      setResultDistance(data.distance_km?.toString() || "");
      setResultSpeed((data as any).avg_speed_kmh?.toString() || "");
      setResultNotes((data as any).notes || "");
    }
  };

  const handleCheckIn = async () => {
    if (!reservation?.id || checkingIn) return;
    setCheckingIn(true);
    try {
      const { data, error } = await supabase.functions.invoke("event-school-checkin", {
        body: { reservation_id: reservation.id },
      });
      if (error || !data?.ok) {
        toast({
          title: "No pudimos registrar tu check-in",
          description: data?.error || error?.message || "Intentá nuevamente.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Check-in registrado ✓", description: "Ahora podés cargar tu resultado." });
      await loadReservation();
      await loadParticipantByReservation(reservation.id, event!.id);
    } finally {
      setCheckingIn(false);
    }
  };

  const handleSubmitRecordResult = async () => {
    if (!reservation?.id || !alumno) return;
    const km = parseFloat(resultDistance);
    if (!Number.isFinite(km) || km <= 0) {
      toast({ title: "Ingresá una distancia válida (km)", variant: "destructive" });
      return;
    }
    setSubmittingResult(true);
    try {
      const { data, error } = await supabase.functions.invoke("get-event-participant-by-token", {
        body: {
          action: "submit_distance_authenticated",
          reservation_id: reservation.id,
          distance_km: km,
          comment: resultNotes.trim() || null,
        },
      });
      if (error || !data?.ok) {
        toast({
          title: "No pudimos guardar tu resultado",
          description: data?.error || error?.message || "Intentá nuevamente.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Resultado cargado correctamente ✓" });
      setShowResultForm(false);
      await loadParticipantByReservation(reservation.id, event!.id);
      logEventResultSubmission({
        eventId: event!.id,
        eventTitle: event?.title,
        alumnoId: alumno.id,
        alumnoEmail: alumno.email,
        source: "event_detail",
        distanceKm: km,
        comment: resultNotes.trim() || null,
        isEdit: !!data?.was_edit,
      });
    } finally {
      setSubmittingResult(false);
    }
  };

  const handleSubmitResult = async () => {
    if (!id || !alumno) return;
    if (isImpersonating) {
      toast({
        title: "Modo solo lectura",
        description: "No se pueden registrar resultados mientras se ve la cuenta de otro alumno.",
        variant: "destructive",
      });
      return;
    }
    setSubmittingResult(true);
    const payload = {
      distance_km: resultDistance ? parseFloat(resultDistance) : null,
      avg_speed_kmh: resultSpeed ? parseFloat(resultSpeed) : null,
      notes: resultNotes.trim() || null,
      updated_at: new Date().toISOString(),
    };
    let error;
    if (existingResult) {
      ({ error } = await supabase
        .from("event_results")
        .update(payload as any)
        .eq("id", existingResult.id));
    } else {
      ({ error } = await supabase
        .from("event_results")
        .insert({ ...payload, event_id: id, alumno_id: alumno.id } as any));
    }
    setSubmittingResult(false);
    if (error) {
      toast({ title: "Error", description: "No se pudo guardar el resultado.", variant: "destructive" });
    } else {
      toast({ title: "Resultado cargado correctamente." });
      setShowResultForm(false);
      await loadResult(id, alumno.id);
      // Audit log: registra cada submit/edición
      logEventResultSubmission({
        eventId: id,
        eventTitle: event?.title,
        alumnoId: alumno.id,
        alumnoEmail: alumno.email,
        source: "event_detail",
        distanceKm: payload.distance_km,
        comment: payload.notes,
        isEdit: !!existingResult,
      });
    }
  };

  const handleReservationCreated = (resData: any) => {
    setReservation(resData as unknown as Reservation);
  };

  const riminiPending =
    id === RIMINI_2027_ID &&
    event?.id === id &&
    !reservation &&
    (sessionLoading || (alumno && riminiLookup?.student !== alumno.id));
  if (loading || riminiPending) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Cargando...</div>
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4 px-6 text-center">
        <p className="text-muted-foreground">Evento no encontrado.</p>
        {!hasSession && (
          <div className="max-w-sm space-y-3">
            <p className="text-xs text-muted-foreground">
              Si es un viaje en borrador, solo se ve con una sesión de administrador iniciada en esta ventana.
            </p>
            <Button onClick={() => navigate(`/admin/login?returnTo=${encodeURIComponent(`/eventos/${id}`)}`)}>
              Iniciar sesión como administrador
            </Button>
          </div>
        )}
        <Button variant="outline" onClick={handleBack}>
          Volver
        </Button>
      </div>
    );
  }

  if (isContactEvent(event.metadata)) {
    return <ContactEventBooking key={event.id} eventId={event.id} onBack={handleBack} readOnly={isImpersonating} />;
  }

  const d = new Date(event.date + "T12:00:00");
  const rescheduled = eventRescheduledPresentation(event.id);
  const dateFormatted = rescheduled
    ? rescheduled.dateLabel
    : isEventDateTbd(event.metadata)
      ? DATES_TBD_LABEL
      : d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const priceDisplay = getEventPriceDisplay({ ...event, packages_min_price: packagesMinPrice });
  const showDesde = packagesCount > 1;
  const isPaid = priceDisplay.mode === "con_valor" && priceDisplay.price != null;
  const hero = resolveEventHero(
    event.image_url,
    event.metadata,
    placeholderImages[event.type] || placeholderImages.otro,
  );
  const paymentPolicy = parsePaymentPolicy(event.metadata);
  const spotsLeft = event.max_capacity != null ? event.max_capacity - event.spots_taken : null;
  const eventPast = new Date((rescheduled?.end || event.date) + "T23:59:59") < new Date();
  // checkinOpensAt: si el evento define metadata.checkin_opens_at (timestamp ISO),
  // usamos ese momento para habilitar el check-in (permite abrir antes del día oficial).
  // Default: día del evento 00:00 hora local (split '-' para evitar drift de timezone).
  const [evY, evM, evD] = event.date.split("-").map(Number);
  const eventStartLocal = new Date(evY, (evM || 1) - 1, evD || 1, 0, 0, 0);
  const checkinOpensAt: Date = event.metadata?.checkin_opens_at
    ? new Date(event.metadata.checkin_opens_at)
    : eventStartLocal;
  const now = new Date();
  const eventStarted = now >= checkinOpensAt;
  const checkinOpensInFuture = !eventStarted && event.metadata?.checkin_opens_at;
  const checkinOpensLabel = checkinOpensInFuture
    ? checkinOpensAt.toLocaleString("es-AR", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const hasReservation = !!reservation;
  const isActiveReservation = hasReservation && !["cancelada", "rechazada"].includes(reservation!.reservation_status);

  // Event nature from metadata
  const eventNature: string = event.metadata?.event_nature || "propio_con_reserva";
  const isReservable = eventNature === "propio_con_reserva";
  const isInscriptionOnly = eventNature === "propio_solo_inscripcion";
  const isInformativeOnly = eventNature === "propio_informativo" || eventNature === "externo_informativo";
  const isExternal = eventNature === "externo_informativo";
  // Borrador: solo visible para admins (RLS). Vista previa privada sin reservas ni cobros.
  const isDraftPreview = event.estado_publicacion === "borrador";
  const premiumLanding = getPremiumLanding(event.metadata);
  const inquiryCtas = parseInquiryCtas(event.metadata);
  const specialJornada = getSpecialJornada(event.metadata);
  const isBormioLanding = !!premiumLanding && event.id === "e726408b-bf46-45d6-9678-dc426a2d8641";
  const editorialAlpine = premiumLanding?.layout_variant === "editorial_alpine";
  const premiumDates = premiumDateSummary(event);
  const premiumPrice = getEventPriceDisplay({
    ...event,
    currency: packagesCurrency || event.currency,
    packages_min_price: packagesMinPrice,
  });
  const allowsParticipation =
    (isReservable || isInscriptionOnly) && !isDraftPreview && (!rescheduled || rescheduled.newPlacesApproved);
  const isTripLike = event.type === "camp" || event.type === "viaje";
  const isSoldOut = event.estado_publicacion === "agotado";
  const isProximamente = event.estado_publicacion === "proximamente";
  const waitlistEnabled = !!event.waitlist_habilitada;
  const heroContain = hero.fit === "contain";
  const publicAudience = resolveEventPublicAudience(event);
  const isOpenAudience = publicAudience === "open";
  // A basic account is already signed in. Keep the guest flow for open events.
  const studentAccessUrl = "/?" + (hasSession ? "vincular=1&" : "") +
    "returnTo=" + encodeURIComponent(window.location.pathname + window.location.search);
  const studentAccessLabel = hasSession ? "Ver acceso de alumno" : "Iniciar sesión";
  const rimini =
    id === RIMINI_2027_ID &&
    event.id === id &&
    isTripLike &&
    isReservable &&
    !premiumLanding &&
    !rescheduled &&
    !isDraftPreview &&
    !hasReservation &&
    !sessionError &&
    (!alumno || (riminiLookup?.student === alumno.id && riminiLookup.empty));
  const riminiDate =
    event.date === "2027-06-10" &&
    (!event.end_date || event.end_date === "2027-06-18") &&
    !premiumDates.conflict &&
    !isEventDateTbd(event.metadata)
      ? "10 al 18 de junio de 2027"
      : premiumDates.label;

  if ((premiumLanding as any)?.layout_variant === "editorial_maratona") {
    return (
      <>
        <MaratonaEditorialLanding
          title={premiumLanding?.headline || event.title}
          metadata={event.metadata}
          onBack={handleBack}
          eventId={event.id}
          contact={
            alumno
              ? { name: `${alumno.nombre} ${alumno.apellido}`, email: alumno.email || "", phone: alumno.telefono || "" }
              : undefined
          }
          onNativeReserve={(packageId) => {
            setChosenPackageId(packageId);
            if (alumno) setShowReservationDrawer(true);
            else setShowGuestDrawer(true);
          }}
        />
        {alumno && allowsParticipation && (
          <ReservationDrawer
            open={showReservationDrawer}
            onOpenChange={setShowReservationDrawer}
            event={event}
            alumno={alumno}
            onReserved={handleReservationCreated}
            eventNature={eventNature}
            initialPackageId={chosenPackageId}
            onPackageChange={setChosenPackageId}
          />
        )}
        {allowsParticipation && (
          <GuestReservationDrawer
            open={showGuestDrawer}
            onOpenChange={setShowGuestDrawer}
            eventId={event.id}
            eventName={event.title}
            initialPackageId={chosenPackageId}
            onPackageChange={setChosenPackageId}
          />
        )}
      </>
    );
  }

  // These are the same controls in both layouts. Only their position changes.
  const paymentNotice = paymentPolicy?.external_portal && !(alumno && isActiveReservation) && (
    <section id="formas-de-pago">
      <EventPaymentPolicyNotice policy={paymentPolicy} titled />
    </section>
  );
  const bookingActions = (
    <>
      {/* ═══ NO RESERVATION CTAs ═══ */}
      {inquiryCtas.length === 0 &&
        alumno &&
        !(premiumLanding && event.id === "e726408b-bf46-45d6-9678-dc426a2d8641") &&
        allowsParticipation &&
        !hasReservation &&
        !eventPast &&
        spotsLeft !== 0 &&
        !isSoldOut &&
        !isProximamente && (
          <div className="glass-card rounded-xl p-5 space-y-4 animate-fade-in">
            <div className="text-center space-y-2">
              <h3 className="font-heading font-semibold text-foreground">
                {isInscriptionOnly ? "¿Querés inscribirte?" : "¿Querés reservar tu lugar?"}
              </h3>
            </div>
            <Button
              variant="gold"
              className="w-full h-12 text-sm"
              disabled={isImpersonating}
              onClick={() => {
                if (isImpersonating) {
                  toast({
                    title: "Modo solo lectura",
                    description: "Estás viendo la cuenta como super admin: no podés crear reservas.",
                    variant: "destructive",
                  });
                  return;
                }
                setShowReservationDrawer(true);
              }}
            >
              {isInscriptionOnly ? (
                <>
                  <CheckCircle className="w-4 h-4 mr-2" /> {isImpersonating ? "Solo lectura" : "Inscribirme"}
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4 mr-2" /> {isImpersonating ? "Solo lectura" : "Reservar"}
                </>
              )}
            </Button>
          </div>
        )}

      {alumno &&
        allowsParticipation &&
        !hasReservation &&
        !eventPast &&
        spotsLeft === 0 &&
        !isSoldOut &&
        !isProximamente && (
          <div className="glass-card rounded-xl p-5 text-center space-y-2 animate-fade-in">
            <Users className="w-8 h-8 text-muted-foreground mx-auto" />
            <p className="text-sm text-muted-foreground">No hay cupos disponibles en este momento.</p>
          </div>
        )}

      {inquiryCtas.length === 0 &&
        !alumno &&
        !(premiumLanding && event.id === "e726408b-bf46-45d6-9678-dc426a2d8641") &&
        allowsParticipation &&
        !eventPast &&
        spotsLeft !== 0 &&
        !isSoldOut &&
        !isProximamente && (
          <div className="glass-card rounded-xl p-5 space-y-4 animate-fade-in">
            <div className="text-center space-y-1">
              <h3 className="font-heading font-semibold text-foreground">
                {isInscriptionOnly ? "¿Querés inscribirte?" : "¿Querés reservar tu lugar?"}
              </h3>
              <p className="text-xs text-muted-foreground">
                {isOpenAudience
                  ? "Elegí tu paquete y completá tus datos para reservar."
                  : hasSession ? "Esta actividad requiere una ficha de alumno habilitada." : "Iniciá sesión con tu cuenta de alumno para continuar."}
              </p>
            </div>
            {isOpenAudience && (
              <Button variant="gold" className="w-full h-12 text-sm" onClick={() => setShowGuestDrawer(true)}>
                <CreditCard className="w-4 h-4 mr-2" />
                {isInscriptionOnly ? "INSCRIBIRME" : "RESERVAR MI LUGAR"}
              </Button>
            )}
            {(!hasSession || !isOpenAudience) && <Button
              variant={isOpenAudience ? "link" : "outline"}
              className={isOpenAudience ? "w-full h-auto text-xs text-muted-foreground" : "w-full"}
              onClick={() =>
                navigate(studentAccessUrl)
              }
            >
              {isOpenAudience ? "Ya tenés cuenta en Reybaud? Iniciar sesión" : studentAccessLabel}
            </Button>}
            {isOpenAudience && (
              <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
                No necesitás ser alumno de Ciclismo Reybaud para participar. Después de reservar te enviamos por email
                un enlace privado para gestionar tu viaje, pagos y datos.
              </p>
            )}
          </div>
        )}
    </>
  );

  return (
    <div
      data-rimini-landing={rimini || undefined}
      className={`min-h-screen bg-background flex flex-col ${premiumLanding ? "alpine-event" : ""} ${isBormioLanding ? "alpine-gold" : ""} ${rimini ? "[--muted-foreground:0_0%_72%] [--primary-foreground:0_0%_7%]" : ""}`}
    >
      {/* Hero Image */}
      <div
        className={
          rimini && hero.mode === "carousel" && hero.displayStyle === "contain_blur_background"
            ? "relative [--gallery-height:clamp(13rem,66vw,28rem)] [&>div:first-child]:h-[var(--gallery-height)] [&_[aria-roledescription=slide]]:h-[var(--gallery-height)]"
            : "relative"
        }
      >
        {editorialAlpine ? (
          <AlpineEditorialHero
            title={premiumLanding?.headline || event.title}
            subtitle={premiumLanding?.subheadline?.split("—")[0]?.trim() || "Italia · Suiza · Austria"}
            dateLabel={premiumDates.label}
            days={event.duration_days}
            nights={event.duration_nights}
            price={premiumPrice.price}
            currency={premiumPrice.currency}
            capacity={event.max_capacity}
            imageUrl={premiumLanding?.hero_image}
          />
        ) : (
          <EventHeroMedia hero={hero} title={rescheduled?.title || event.title} />
        )}
        {event.image_url && event.metadata?.image_credit && (
          <span className="absolute z-20 bottom-1 right-2 rounded bg-background/70 px-1.5 py-0.5 text-[10px] text-foreground/80">
            {event.metadata.image_credit}
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleBack}
          className="absolute z-30 top-4 left-4 w-9 h-9 rounded-full bg-background/80 backdrop-blur-sm text-foreground hover:bg-background"
          aria-label="Volver"
        >
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleShare}
          className="absolute z-30 top-4 right-16 w-9 h-9 rounded-full bg-background/80 backdrop-blur-sm hover:bg-background"
          aria-label="Compartir evento"
        >
          <Share2 className="w-5 h-5 text-foreground/70" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => toggleFavorite(event.id)}
          className="absolute z-30 top-4 right-4 w-9 h-9 rounded-full bg-background/80 backdrop-blur-sm hover:bg-background"
          aria-label={isFavorite(event.id) ? "Quitar de favoritos" : "Agregar a favoritos"}
        >
          <Heart
            className={`w-5 h-5 transition-colors ${isFavorite(event.id) ? (isBormioLanding ? "fill-primary text-primary" : "fill-red-500 text-red-500") : "text-foreground/70"}`}
          />
        </Button>
        {!editorialAlpine && !rimini && (
          <div
            className={
              heroContain
                ? "px-4 pt-3 flex items-center gap-2 w-full max-w-md md:max-w-2xl mx-auto"
                : "absolute bottom-4 left-4 flex items-center gap-2"
            }
          >
            {rescheduled && (
              <span className="text-[10px] font-heading px-2.5 py-1 rounded-full border border-primary bg-primary text-primary-foreground">
                {rescheduled.status}
              </span>
            )}
            <span
              className={`text-[10px] font-heading uppercase tracking-wider px-2.5 py-1 rounded-full border ${premiumLanding ? "bg-background/80 text-foreground border-primary" : typeBadgeColors[event.type] || typeBadgeColors.otro}`}
            >
              {eventTypeBadgeLabel(event.metadata, typeLabels[event.type] || event.type)}
            </span>
          </div>
        )}
      </div>

      <main className={"flex-1 px-4 " + (editorialAlpine ? "pb-44" : rimini ? "pb-28" : "pb-24 -mt-2")}>
        <div
          className={`w-full mx-auto space-y-4 animate-fade-in ${premiumLanding ? "max-w-md md:max-w-5xl" : "max-w-md md:max-w-2xl"}`}
        >
          {editorialAlpine && isDraftPreview && (
            <div className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground">
              Vista previa privada (borrador) — solo administradores. Reservas y cobros desactivados.
            </div>
          )}
          {/* Title & Date */}
          {rimini && <RiminiIntro event={event} dateLabel={riminiDate} />}
          {!editorialAlpine && !rimini && (
            <div className="space-y-3">
              {isDraftPreview && (
                <div className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground">
                  Vista previa privada (borrador) — solo administradores. Reservas y cobros desactivados.
                </div>
              )}
              {premiumLanding &&
                event.metadata?.premium_landing?.show_itinerant_capacity_banner === true &&
                event.max_capacity != null && (
                  <div
                    role="note"
                    className="border-l-[3px] border-[hsl(var(--alpine-red))] bg-card/80 px-4 py-3 space-y-1"
                    aria-label="Cupos limitados del viaje"
                  >
                    <p className="text-[10px] font-heading font-semibold uppercase tracking-[0.14em] text-[hsl(var(--alpine-red))]">
                      Viaje itinerante · Grupo reducido
                    </p>
                    <p className="text-sm leading-snug text-foreground">
                      Por la logística del recorrido,{" "}
                      <strong className="font-heading font-bold">solo {event.max_capacity} cupos en total.</strong>
                    </p>
                  </div>
                )}
              <h1
                className={`font-heading font-bold text-foreground leading-tight ${premiumLanding ? "text-3xl md:text-5xl uppercase" : "text-2xl"}`}
              >
                {rescheduled?.title || premiumLanding?.headline || event.title}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-primary" />
                  <span className="capitalize">
                    {rescheduled?.dateLabel || (premiumLanding ? premiumDates.label : dateFormatted)}
                  </span>
                </span>
                {event.start_time && (
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-primary" />
                    {event.start_time.slice(0, 5)} hs
                  </span>
                )}
              </div>
              {rescheduled && <p className="text-xs text-muted-foreground">{rescheduled.originalDateLabel}</p>}
              {rescheduled?.newPlacesApproved && <p className="text-xs text-foreground">{rescheduled.saleNote}</p>}
              {premiumLanding && (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-border py-4">
                  {event.duration_days && <span className="text-sm text-foreground">{event.duration_days} días</span>}
                  {event.duration_nights && (
                    <span className="text-sm text-foreground">{event.duration_nights} noches</span>
                  )}
                  {premiumPrice.price != null && (
                    <a
                      href="#precio"
                      className="ml-auto text-primary font-heading font-bold text-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <span className="text-xs font-normal text-muted-foreground">Desde · EUR </span>
                      {formatPrice(premiumPrice.price, premiumPrice.currency)}
                    </a>
                  )}
                </div>
              )}
              {premiumLanding && isDraftPreview && premiumDates.conflict && (
                <p className="text-xs text-muted-foreground border-l-2 border-primary pl-3">
                  Revisión de fecha: inicio {event.date}, fin {event.end_date || "sin cargar"}; no coinciden con{" "}
                  {event.duration_days} días. Pendiente de confirmación.
                </p>
              )}
              {event.location && (
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <MapPin className="w-4 h-4 text-primary" />
                  <span>{event.location}</span>
                </div>
              )}
              {/* Quick event details inline when reserved (trips only) */}
              {isActiveReservation && isTripLike && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {event.duration_days && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground">
                      <Sun className="w-3.5 h-3.5" /> {event.duration_days} día{event.duration_days > 1 ? "s" : ""}
                    </span>
                  )}
                  {event.duration_nights != null && event.duration_nights > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground">
                      <Moon className="w-3.5 h-3.5" /> {event.duration_nights} noche
                      {event.duration_nights > 1 ? "s" : ""}
                    </span>
                  )}
                  {event.level && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground">
                      <Mountain className="w-3.5 h-3.5" /> {event.level}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════ */}
          {/* PRIORITY: Active reservation → show status card FIRST      */}
          {/* ═══════════════════════════════════════════════════════════ */}
          {/* Cartel comercial editable por admin (banner amarillo/azul/verde según tipo) */}
          {!isActiveReservation && !paymentPolicy && (
            <EventPriceBanner
              texto={event.precio_aviso_texto}
              tipo={event.precio_aviso_tipo}
              hasta={event.precio_aviso_hasta}
              activo={event.precio_aviso_activo}
            />
          )}

          {!rimini && paymentNotice}

          {alumno && isActiveReservation && reservation && (
            <ReservationStatusCard
              reservation={reservation}
              alumnoId={alumno.id}
              eventCurrency={event.currency}
              eventId={event.id}
              eventDate={event.date}
              eventTitle={event.title}
              eventType={event.type}
              eventMetadata={event.metadata}
              reglamentoUrl={event.metadata?.reglamento}
              whatsappUrl={event.metadata?.whatsapp_url}
              alumnoNombre={alumno?.nombre}
              hideHelpAndCancel
              onPaymentReported={loadReservation}
              /* Cambiar paquete — cuando el evento lo permite y falta más que dias_limite */
              afterPackageSlot={
                alumno &&
                isActiveReservation &&
                reservation &&
                event.permite_cambio_paquete_alumno &&
                packagesCount > 1 &&
                (() => {
                  const today = new Date();
                  today.setHours(0, 0, 0, 0);
                  const [ey, em, ed] = event.date.substring(0, 10).split("-").map(Number);
                  const evDate = new Date(ey, em - 1, ed);
                  const days = Math.ceil((evDate.getTime() - today.getTime()) / 86400000);
                  const limit = event.dias_limite_cambio_alumno ?? 60;
                  if (days < limit) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => setShowChangePackage(true)}
                      className="w-full rounded-xl border border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10 px-4 py-3 text-left transition-colors"
                    >
                      <p className="text-sm font-medium text-primary">¿Querés cambiar tu paquete?</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Simulá el impacto y enviá tu solicitud · disponible hasta {limit} días antes del viaje
                      </p>
                    </button>
                  );
                })()
              }
            />
          )}

          {alumno && reservation && (
            <StudentChangePackageDrawer
              open={showChangePackage}
              onOpenChange={setShowChangePackage}
              reservationId={reservation.id}
              eventId={event.id}
              alumnoId={alumno.id}
              currentPackageId={reservation.package_id}
              eventTitle={event.title}
              onSubmitted={loadReservation}
            />
          )}

          {/* Event Announcements — show after status when reserved */}
          {id && isActiveReservation && !["carrera"].includes(event.type) && (
            <>
              <EventAnnouncementsSection eventId={id} />
              <EventRoadbook eventId={id} />
            </>
          )}

          {/* Help + Cancel — al final de la landing del evento */}
          {alumno && isActiveReservation && reservation && (
            <ReservationHelpFooter
              reservationId={reservation.id}
              eventTitle={event.title}
              eventDate={event.date}
              eventType={event.type}
              reglamentoUrl={event.metadata?.reglamento}
              whatsappUrl={event.metadata?.whatsapp_url}
              alumnoNombre={alumno?.nombre}
              cancellationPolicy={{
                allow_cancellation: event.metadata?.allow_cancellation ?? false,
                cancellation_days_before: event.metadata?.cancellation_days_before ?? 7,
                cancellation_type: event.metadata?.cancellation_type ?? "sin_penalidad",
                cancellation_text_short: event.metadata?.cancellation_text_short ?? "",
                cancellation_text_full: event.metadata?.cancellation_text_full ?? "",
                require_reason: event.metadata?.require_cancellation_reason ?? false,
              }}
              canCancel={(() => {
                const policy = event.metadata;
                if (!policy?.allow_cancellation) return false;
                if (["cancelada", "rechazada", "cancelacion_solicitada"].includes(reservation.reservation_status))
                  return false;
                const daysBefore = policy?.cancellation_days_before ?? 7;
                const daysUntil = event.date
                  ? Math.ceil((new Date(event.date + "T00:00:00").getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                  : 999;
                return daysUntil >= daysBefore;
              })()}
              onCancelled={loadReservation}
            />
          )}

          {/* Promo code banner (from ?promo= query) */}
          {!isActiveReservation && promoCode && <EventPromoBanner promo={promo} code={promoCode} />}

          {/* ═══════════════════════════════════════════════════════════ */}
          {/* Price & Quick Details — only when NOT reserved             */}
          {/* ═══════════════════════════════════════════════════════════ */}
          {!premiumLanding &&
            !isActiveReservation &&
            (isPaid || priceDisplay.mode === "gratuito" || event.max_capacity || event.duration_days) && (
              <div
                className={rimini ? "border-y border-border py-3 space-y-2.5" : "glass-card rounded-xl p-5 space-y-4"}
              >
                {isPaid &&
                  (() => {
                    const disc = applyDiscount(priceDisplay.price!, "eventos", false, id);
                    return (
                      <div className="flex items-baseline justify-between">
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-heading">
                            {showDesde
                              ? "Desde · Precio por persona"
                              : packagesCount === 1
                                ? "Precio del paquete disponible"
                                : "Precio por persona"}
                          </p>
                          {disc.discount ? (
                            <>
                              <p className="text-sm text-muted-foreground line-through">
                                {formatPrice(disc.original, priceDisplay.currency)}
                              </p>
                              <p className="text-2xl font-heading font-bold text-primary leading-tight">
                                {formatPrice(disc.final, priceDisplay.currency)}
                              </p>
                              <p className="text-xs text-emerald-400">
                                {disc.discount.nombre} (-{disc.discount.valor}%)
                              </p>
                            </>
                          ) : (
                            <p className="text-2xl font-heading font-bold text-primary leading-tight">
                              {formatPrice(priceDisplay.price!, priceDisplay.currency)}
                            </p>
                          )}
                        </div>
                        {spotsLeft != null && (
                          <div
                            className={`text-right ${spotsLeft <= 5 ? "text-destructive" : "text-muted-foreground"}`}
                          >
                            <p className="text-lg font-heading font-bold">{spotsLeft > 0 ? spotsLeft : 0}</p>
                            <p className="text-[10px] uppercase tracking-wider">cupos</p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                {priceDisplay.mode === "gratuito" && (
                  <div className="flex items-baseline justify-between">
                    <p className="text-sm font-heading font-semibold text-emerald-400">Evento gratuito</p>
                    {spotsLeft != null && (
                      <div className={`text-right ${spotsLeft <= 5 ? "text-destructive" : "text-muted-foreground"}`}>
                        <p className="text-lg font-heading font-bold">{spotsLeft > 0 ? spotsLeft : 0}</p>
                        <p className="text-[10px] uppercase tracking-wider">cupos</p>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {event.duration_days && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground">
                      <Sun className="w-3.5 h-3.5" /> {event.duration_days} día{event.duration_days > 1 ? "s" : ""}
                    </span>
                  )}
                  {event.duration_nights != null && event.duration_nights > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground">
                      <Moon className="w-3.5 h-3.5" /> {event.duration_nights} noche
                      {event.duration_nights > 1 ? "s" : ""}
                    </span>
                  )}
                  {event.level && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground">
                      <Mountain className="w-3.5 h-3.5" /> {event.level}
                    </span>
                  )}
                  {!isPaid && priceDisplay.mode !== "gratuito" && spotsLeft != null && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground">
                      <Users className="w-3.5 h-3.5" /> {spotsLeft > 0 ? `${spotsLeft} cupos` : "Sin cupos"}
                    </span>
                  )}
                </div>
              </div>
            )}

          {id && premiumLanding && (
            <EventPremiumLanding
              eventId={id}
              config={premiumLanding}
              isDraftPreview={isDraftPreview}
              itinerario={Array.isArray(event.metadata?.itinerario) ? event.metadata.itinerario : []}
              description={event.description || event.short_description}
              incluye={toItems((event as any).incluye ?? event.metadata?.incluye, event.metadata?.included_text)}
              noIncluye={toItems(
                (event as any).no_incluye ?? event.metadata?.no_incluye,
                event.metadata?.not_included_text,
              )}
              reglamento={extractReglamento(event.metadata)}
              faq={event.metadata?.faq}
              packagesCta={
                !isActiveReservation && packagesCount > 0 ? (
                  <EventPackagesDrawer
                    eventId={id}
                    premium
                    triggerClassName={
                      editorialAlpine
                        ? "h-12 w-full rounded-xl border-0 bg-primary font-semibold text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground focus-visible:ring-primary"
                        : undefined
                    }
                    onReserve={
                      inquiryCtas.length === 0 &&
                      allowsParticipation &&
                      !hasReservation &&
                      !eventPast &&
                      spotsLeft !== 0 &&
                      !isSoldOut &&
                      !isProximamente
                        ? (pkgId: string | null) => {
                            if (pkgId) setChosenPackageId(pkgId);
                            if (!alumno) {
                              if (isOpenAudience) {
                                setShowGuestDrawer(true);
                              } else {
                                navigate(studentAccessUrl);
                              }
                              return;
                            }
                            if (isImpersonating) {
                              toast({
                                title: "Modo solo lectura",
                                description: "Estás viendo la cuenta como super admin: no podés crear reservas.",
                                variant: "destructive",
                              });
                              return;
                            }
                            setShowReservationDrawer(true);
                          }
                        : undefined
                    }
                    reserveLabel={
                      !alumno && !isOpenAudience
                        ? studentAccessLabel
                        : isInscriptionOnly
                          ? "Inscribirme"
                          : "Reservar mi lugar"
                    }
                    reserveDisabled={!!alumno && isImpersonating}
                    selectPackage={!!alumno || isOpenAudience}
                    selectedPackageId={chosenPackageId}
                    onSelectedPackageChange={setChosenPackageId}
                    soldOut={isSoldOut}
                    waitlistEnabled={waitlistEnabled}
                    onWaitlist={waitlistEnabled ? () => navigate(`/eventos/${event.id}/lista-espera`) : undefined}
                  />
                ) : null
              }
            />
          )}

          {/* Botón siempre visible: ver precios, paquetes e inclusiones (también funciona sin login) */}
          {!premiumLanding && !isActiveReservation && id && packagesCount > 0 && (
            <div id="precios" className={rimini ? "scroll-mt-6 grid grid-cols-2 gap-2" : "scroll-mt-6"}>
              {rimini && (
                <a
                  href="#programa"
                  className="min-h-12 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary text-primary-foreground font-heading font-semibold uppercase tracking-wide text-sm hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Ver programa <ArrowDown aria-hidden="true" className="w-4 h-4" />
                </a>
              )}
              <EventPackagesDrawer
                eventId={id}
                label={rimini ? "Ver paquetes" : undefined}
                triggerClassName={
                  rimini
                    ? "w-full min-h-12 rounded-lg border-primary px-2 font-heading font-semibold uppercase text-sm tracking-wide text-primary hover:bg-primary/10 hover:text-primary"
                    : undefined
                }
                onReserve={
                  inquiryCtas.length === 0 &&
                  allowsParticipation &&
                  !hasReservation &&
                  !eventPast &&
                  spotsLeft !== 0 &&
                  !isSoldOut &&
                  !isProximamente
                    ? (pkgId: string | null) => {
                        if (pkgId) setChosenPackageId(pkgId);
                        if (!alumno) {
                          if (isOpenAudience) {
                            setShowGuestDrawer(true);
                          } else {
                            navigate(studentAccessUrl);
                          }
                          return;
                        }
                        if (isImpersonating) {
                          toast({
                            title: "Modo solo lectura",
                            description: "Estás viendo la cuenta como super admin: no podés crear reservas.",
                            variant: "destructive",
                          });
                          return;
                        }
                        setShowReservationDrawer(true);
                      }
                    : undefined
                }
                reserveLabel={
                  !alumno && !isOpenAudience
                    ? studentAccessLabel
                    : isInscriptionOnly
                      ? "Inscribirme"
                      : "Reservar mi lugar"
                }
                reserveDisabled={!!alumno && isImpersonating}
                selectPackage={!!alumno || isOpenAudience}
                selectedPackageId={chosenPackageId}
                onSelectedPackageChange={setChosenPackageId}
                soldOut={isSoldOut}
                waitlistEnabled={waitlistEnabled}
                onWaitlist={waitlistEnabled ? () => navigate(`/eventos/${event.id}/lista-espera`) : undefined}
              />
            </div>
          )}

          {/* ═══ SOLD OUT / PRÓXIMAMENTE ═══ */}
          {allowsParticipation && !hasReservation && !eventPast && (isSoldOut || isProximamente) && (
            <div className="glass-card rounded-xl p-5 text-center space-y-3 animate-fade-in border border-primary/30">
              <Users className="w-8 h-8 text-primary mx-auto" />
              <div>
                <h3 className="font-heading font-semibold text-foreground text-lg">
                  {isSoldOut ? "Agotado" : "Próximamente"}
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {isSoldOut
                    ? "No quedan lugares disponibles en este momento."
                    : "Este evento aún no abrió inscripciones."}
                </p>
              </div>
              {waitlistEnabled && (
                <Button
                  variant="gold"
                  className="w-full h-11 text-sm"
                  onClick={() => navigate(`/eventos/${event.id}/lista-espera`)}
                >
                  Anotarme a la lista de espera
                </Button>
              )}
            </div>
          )}

          {specialJornada && !eventPast && !isDraftPreview && (
            <div className="glass-card rounded-xl p-5 space-y-3 animate-fade-in">
              <h3 className="font-heading font-semibold text-foreground text-center">
                Jornada gratuita · Cupos limitados
              </h3>
              <Button variant="gold" className="w-full h-12 text-sm" onClick={() => navigate(specialJornada.path)}>
                <CheckCircle className="w-4 h-4 mr-2" /> Inscribirme
              </Button>
              <p className="text-xs text-muted-foreground text-center">
                No requiere pago ni cuenta. Confirmás tu lugar en la inscripción.
              </p>
            </div>
          )}

          {inquiryCtas.length > 0 && !eventPast && (
            <>
              <Button asChild variant="gold" className="w-full h-12 mb-3">
                <a href={packageWhatsAppUrl(event.title)} target="_blank" rel="noopener noreferrer">
                  Consultar paquete por WhatsApp
                </a>
              </Button>
              <p className="text-xs text-muted-foreground mb-2">
                ¿Preferís que te escribamos? Dejar consulta (opcional, no es una reserva):
              </p>
              <EventInquiryCtas eventId={event.id} eventTitle={event.title} ctas={inquiryCtas} secondary />
            </>
          )}

          {!rimini && bookingActions}

          {/* Cancelled/rejected → re-reserve */}
          {alumno &&
            allowsParticipation &&
            hasReservation &&
            !isActiveReservation &&
            !eventPast &&
            spotsLeft !== 0 &&
            !isSoldOut && (
              <div className="glass-card rounded-xl p-5 space-y-3 animate-fade-in">
                <p className="text-sm text-muted-foreground text-center">
                  Tu {isInscriptionOnly ? "inscripción" : "reserva"} anterior fue{" "}
                  {reservation!.reservation_status === "cancelada" ? "cancelada" : "rechazada"}. Podés iniciar una nueva
                  si lo deseás.
                </p>
                <Button variant="gold" className="w-full" onClick={() => setShowReservationDrawer(true)}>
                  {isInscriptionOnly ? (
                    <>
                      <CheckCircle className="w-4 h-4 mr-2" /> Nueva inscripción
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4 mr-2" /> Nueva reserva
                    </>
                  )}
                </Button>
              </div>
            )}

          {/* Beneficio de alumno de esta carrera: solo para alumno autorizado; nada para el público */}
          {event.type === "carrera" && !isDraftPreview && <EventBenefitSection eventId={event.id} />}

          {/* Informative events (hidden for special jornadas: their own CTA block above already explains the signup) */}
          {isInformativeOnly && !eventPast && !specialJornada && (
            <div className="glass-card rounded-xl p-5 text-center space-y-3 animate-fade-in">
              <AlertCircle className="w-8 h-8 text-muted-foreground mx-auto" />
              <p className="text-sm text-muted-foreground">
                {isExternal
                  ? "Este evento es organizado por un tercero. Te lo compartimos porque puede ser de tu interés."
                  : event.metadata?.rsvp_enabled === true
                    ? "Confirmá tu asistencia para el fondo, la parrilla o ambos. Podés anotar acompañantes y solicitar la participación de un amigo ciclista, sujeto a aprobación de Claudio. Los pagos se gestionan después, por separado."
                    : "Este evento es solo informativo. No requiere inscripción."}
              </p>
              {event.metadata?.rsvp_enabled === true && !isDraftPreview && (
                <Button
                  variant="gold"
                  className="mt-3 w-full sm:w-auto"
                  onClick={() => navigate(`/eventos/${event.id}/confirmar`)}
                >
                  <CheckCircle className="w-4 h-4 mr-2" /> Confirmar asistencia · VOY / NO VOY
                </Button>
              )}
              {event.metadata?.web_url && (
                <a href={event.metadata.web_url} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" className="mt-2">
                    <ExternalLink className="w-4 h-4 mr-2" /> Ver sitio del organizador
                  </Button>
                </a>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════ */}
          {/* SECONDARY CONTENT: Description, Itinerary, etc.           */}
          {/* ═══════════════════════════════════════════════════════════ */}

          {rimini && (
            <>
              {packagesCount === 0 && (
                <a
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary font-heading uppercase text-primary-foreground"
                  href="#programa"
                >
                  Ver programa
                </a>
              )}
              <section
                id="programa"
                tabIndex={-1}
                aria-label="Programa día por día"
                className="scroll-mt-4 [&_.glass-card]:p-4 [&_h3]:text-lg [&_h3]:normal-case"
              >
                <EventRoadbook eventId={event.id} />
              </section>
              {(event.description || event.short_description) && (
                <details className="group rounded-xl border border-border bg-card">
                  <summary className="flex items-center justify-between gap-3 cursor-pointer list-none p-4 font-heading text-lg font-semibold [&::-webkit-details-marker]:hidden">
                    El hotel y la experiencia
                    <ChevronDown aria-hidden="true" className="h-5 w-5 text-primary group-open:rotate-180" />
                  </summary>
                  <p className="px-4 pb-5 text-sm text-foreground/90 leading-relaxed whitespace-pre-line">
                    {event.description || event.short_description}
                  </p>
                </details>
              )}
            </>
          )}

          {/* Description */}
          {!rimini && !premiumLanding && (event.description || event.short_description) && (
            <div className="glass-card rounded-xl p-5 space-y-2">
              <h3 className="font-heading font-semibold text-sm text-foreground uppercase tracking-wide">
                {isActiveReservation && isTripLike ? "Sobre el viaje" : "Descripción"}
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {event.description || event.short_description}
              </p>
            </div>
          )}

          {/* What's included / not included — collapsible checklist */}
          {!premiumLanding && <div id="que-incluye" className="scroll-mt-14" />}
          {!premiumLanding && (
            <EventInclusions
              incluye={(event as any).incluye ?? event.metadata?.incluye}
              noIncluye={(event as any).no_incluye ?? event.metadata?.no_incluye}
              incluyeText={event.metadata?.included_text}
              noIncluyeText={event.metadata?.not_included_text}
              defaultCollapsed={rimini || (isTripLike && isActiveReservation)}
            />
          )}

          {/* Public roadbook for trip/camp before reservation. Reserved users already see it above. */}
          {!rimini && id && isTripLike && !isActiveReservation && <EventRoadbook eventId={id} />}

          {/* Itinerary */}
          {!premiumLanding &&
            event.metadata?.itinerario &&
            Array.isArray(event.metadata.itinerario) &&
            event.metadata.itinerario.length > 0 && (
              <div className="glass-card rounded-xl p-5 space-y-3">
                <h3 className="font-heading font-semibold text-sm text-foreground uppercase tracking-wide">
                  Itinerario
                </h3>
                <div className="space-y-2">
                  {event.metadata.itinerario.map((item: any, i: number) => (
                    <div key={i} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <div className="w-2 h-2 rounded-full bg-primary mt-1.5" />
                        {i < event.metadata.itinerario.length - 1 && <div className="w-px flex-1 bg-border" />}
                      </div>
                      <div className="pb-3">
                        {item.dia && <p className="text-xs font-heading font-semibold text-primary">{item.dia}</p>}
                        <p className="text-sm text-muted-foreground">{item.descripcion || item}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {rimini && paymentNotice}
          {/* Reglamento y condiciones */}
          {!premiumLanding && <EventReglamentoSection metadata={event.metadata} />}
          {rimini && bookingActions}

          {/* More info links */}
          {(event.metadata?.reglamento || event.metadata?.web_url || event.metadata?.whatsapp_url) &&
            !isActiveReservation && (
              <div className="glass-card rounded-xl p-5 space-y-3">
                <h3 className="font-heading font-semibold text-sm text-foreground uppercase tracking-wide">
                  Más información
                </h3>
                <div className="flex flex-wrap gap-2">
                  {event.metadata.reglamento && (
                    <a
                      href={event.metadata.reglamento}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-muted/60 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" /> Reglamento
                    </a>
                  )}
                  {event.metadata.web_url && (
                    <a
                      href={event.metadata.web_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-muted/60 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Ver web
                    </a>
                  )}
                  {event.metadata.whatsapp_url && (
                    <a
                      href={event.metadata.whatsapp_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Chatear por WhatsApp
                    </a>
                  )}
                </div>
              </div>
            )}

          {/* Event Announcements — when NOT reserved (already shown above for reserved) */}
          {id && !isActiveReservation && !["carrera"].includes(event.type) && (
            <EventAnnouncementsSection eventId={id} />
          )}

          {/* Student result section — record_hora allows anytime; others only after event */}
          {alumno && event.type !== "camp" && event.type !== "viaje" && (eventPast || event.type === "record_hora") && (
            <>
              {event.type === "record_hora" ? (
                // ─── RECORD DE LA HORA: flujo del alumno logueado (Etapa 2B) ───
                !isActiveReservation ? null : !eventStarted ? (
                  // El evento todavía no ocurrió → no permitir check-in ni cargar resultado
                  <div className="glass-card rounded-xl p-5 space-y-2 border border-primary/30 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5 text-primary" />
                      <h2 className="font-heading text-base font-semibold uppercase tracking-wide">
                        Inscripción confirmada
                      </h2>
                    </div>
                    {checkinOpensLabel ? (
                      <>
                        <p className="text-sm text-foreground/90">
                          El check-in abre el <span className="font-semibold text-primary">{checkinOpensLabel} hs</span>
                          .
                        </p>
                        <p className="text-xs text-muted-foreground/80">
                          A esa hora vas a ver el botón{" "}
                          <span className="font-semibold text-foreground/90">"Estoy presente"</span> para confirmar tu
                          asistencia y luego cargar tu resultado.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-muted-foreground">Te esperamos el día del evento.</p>
                        <p className="text-xs text-muted-foreground/80">
                          La carga de resultado estará disponible el día del evento.
                        </p>
                      </>
                    )}
                  </div>
                ) : !reservation?.checkin_at ? (
                  // Tiene reserva activa pero todavía no hizo check-in
                  <div className="glass-card rounded-xl p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5 text-primary" />
                      <h2 className="font-heading text-base font-semibold uppercase tracking-wide">Estás inscripto</h2>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      El día del evento, tocá <span className="font-semibold text-foreground">"Estoy presente"</span>{" "}
                      para confirmar tu asistencia. Después vas a poder cargar tu distancia.
                    </p>
                    <Button variant="gold" className="w-full h-12" onClick={handleCheckIn} disabled={checkingIn}>
                      {checkingIn ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Registrando…
                        </>
                      ) : (
                        <>
                          <CheckCircle className="w-4 h-4 mr-2" /> Estoy presente
                        </>
                      )}
                    </Button>
                  </div>
                ) : participantResult?.time_value !== null &&
                  participantResult?.time_value !== undefined &&
                  !showResultForm ? (
                  // Ya cargó resultado — mostrarlo con opción de editar
                  <div className="glass-card rounded-xl p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Gauge className="w-5 h-5 text-primary" />
                      <h2 className="font-heading text-base font-semibold uppercase tracking-wide">Mi resultado</h2>
                    </div>
                    <p className="text-lg font-semibold text-primary">
                      {Number(participantResult.time_value).toFixed(2)} km
                    </p>
                    {participantResult.participant_comment && (
                      <p className="text-sm text-muted-foreground">{participantResult.participant_comment}</p>
                    )}
                    {participantResult.results_updated_at && (
                      <p className="text-xs text-muted-foreground">
                        Última actualización: {new Date(participantResult.results_updated_at).toLocaleString("es-AR")}
                      </p>
                    )}
                    <Button
                      variant="gold-outline"
                      className="w-full"
                      onClick={() => {
                        setResultDistance(String(participantResult.time_value ?? ""));
                        setResultNotes(participantResult.participant_comment || "");
                        setShowResultForm(true);
                      }}
                    >
                      <Ruler className="w-4 h-4 mr-2" /> Editar mi resultado
                    </Button>
                  </div>
                ) : showResultForm ? (
                  // Form inline para cargar/editar
                  <div className="glass-card rounded-xl p-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <Send className="w-5 h-5 text-primary" />
                      <h2 className="font-heading text-base font-semibold uppercase tracking-wide">
                        {participantResult?.time_value != null ? "Editar resultado" : "Cargar resultado"}
                      </h2>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground mb-2 block">Distancia (km)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Ej: 38.42"
                        value={resultDistance}
                        onChange={(e) => setResultDistance(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground mb-2 block">Comentario (opcional)</Label>
                      <Textarea
                        placeholder="¿Cómo te fue? ¿Algún detalle a contar?"
                        value={resultNotes}
                        onChange={(e) => setResultNotes(e.target.value)}
                        rows={2}
                        maxLength={1000}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="gold"
                        className="flex-1"
                        onClick={handleSubmitRecordResult}
                        disabled={submittingResult}
                      >
                        {submittingResult ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Enviando…
                          </>
                        ) : (
                          "Enviar resultado"
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setShowResultForm(false);
                          if (participantResult?.time_value != null) {
                            setResultDistance(String(participantResult.time_value));
                            setResultNotes(participantResult.participant_comment || "");
                          } else {
                            setResultDistance("");
                            setResultNotes("");
                          }
                        }}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  // Hizo check-in pero todavía no cargó resultado
                  <div className="glass-card rounded-xl p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Ruler className="w-5 h-5 text-primary" />
                      <h2 className="font-heading text-base font-semibold uppercase tracking-wide">
                        Cargar mi resultado
                      </h2>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Hiciste check-in. Cuando termines, cargá tu distancia para sumarte al ranking.
                    </p>
                    <Button
                      variant="gold"
                      className="w-full h-12"
                      onClick={() => {
                        setResultDistance("");
                        setResultNotes("");
                        setShowResultForm(true);
                      }}
                    >
                      <Ruler className="w-4 h-4 mr-2" /> Cargar mi resultado
                    </Button>
                  </div>
                )
              ) : existingResult && !showResultForm ? (
                <div className="glass-card rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Ruler className="w-5 h-5 text-primary" />
                    <h2 className="font-heading text-base font-semibold uppercase tracking-wide">Mi resultado</h2>
                  </div>
                  {existingResult.avg_speed_kmh !== null && (
                    <p className="text-lg font-semibold text-primary">{existingResult.avg_speed_kmh.toFixed(1)} km/h</p>
                  )}
                  {existingResult.distance_km !== null && (
                    <p className="text-sm text-muted-foreground">
                      Distancia: {existingResult.distance_km.toFixed(1)} km
                    </p>
                  )}
                  <Button variant="gold-outline" className="w-full" onClick={() => setShowResultForm(true)}>
                    Editar resultado
                  </Button>
                </div>
              ) : showResultForm ? (
                <div className="glass-card rounded-xl p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Send className="w-5 h-5 text-primary" />
                    <h2 className="font-heading text-base font-semibold uppercase tracking-wide">
                      {existingResult ? "Editar resultado" : "Cargar resultado"}
                    </h2>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-2 block">Velocidad promedio (km/h)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      placeholder="Ej: 38.5"
                      value={resultSpeed}
                      onChange={(e) => setResultSpeed(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-2 block">Distancia (km)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      placeholder="Ej: 32.5"
                      value={resultDistance}
                      onChange={(e) => setResultDistance(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-2 block">Observaciones</Label>
                    <Textarea
                      placeholder="Alguna observación..."
                      value={resultNotes}
                      onChange={(e) => setResultNotes(e.target.value)}
                      rows={2}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button variant="gold" className="flex-1" onClick={handleSubmitResult} disabled={submittingResult}>
                      {submittingResult ? "Enviando..." : "Enviar resultado"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setShowResultForm(false);
                        if (existingResult) {
                          setResultDistance(existingResult.distance_km?.toString() || "");
                          setResultSpeed(existingResult.avg_speed_kmh?.toString() || "");
                          setResultNotes(existingResult.notes || "");
                        }
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="gold" className="w-full h-12" onClick={() => setShowResultForm(true)}>
                  <Ruler className="w-4 h-4 mr-2" /> Cargar mi resultado
                </Button>
              )}
            </>
          )}

          {/* Rankings */}
          {id && <EventRankings eventId={id} eventType={event.type} eventDate={event.date} />}
        </div>
      </main>

      {editorialAlpine && !isActiveReservation && (
        <div className="fixed inset-x-0 bottom-[63px] z-20 border-t border-white/10 bg-[#121213]/95 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            {premiumPrice.price != null && (
              <p className="flex flex-col leading-none">
                <span className="mb-1 text-[11px] text-zinc-400">Desde</span>
                <span className="font-heading text-2xl font-black text-white">
                  {formatPrice(premiumPrice.price, premiumPrice.currency)}
                </span>
              </p>
            )}
            <a
              href="#precio"
              className="inline-flex min-h-11 min-w-[165px] items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Ver paquetes
            </a>
          </div>
        </div>
      )}
      <BottomNav activeTab="eventos" />

      {/* Reservation Drawer */}
      {alumno && event && allowsParticipation && (
        <ReservationDrawer
          open={showReservationDrawer}
          onOpenChange={setShowReservationDrawer}
          event={event}
          alumno={alumno}
          onReserved={handleReservationCreated}
          eventNature={eventNature}
          initialPackageId={chosenPackageId}
          onPackageChange={setChosenPackageId}
          promo={
            promo?.ok
              ? {
                  ok: true,
                  descuento_id: promo.descuento_id,
                  codigo: promo.codigo,
                  tipo: promo.tipo,
                  valor: promo.valor,
                }
              : null
          }
        />
      )}

      {/* Guest checkout drawer (usuarios sin cuenta de alumno) */}
      {event && allowsParticipation && (
        <GuestReservationDrawer
          open={showGuestDrawer}
          onOpenChange={setShowGuestDrawer}
          eventId={event.id}
          eventName={event.title}
          initialPackageId={chosenPackageId}
          onPackageChange={setChosenPackageId}
        />
      )}
    </div>
  );
};

export default EventDetail;
