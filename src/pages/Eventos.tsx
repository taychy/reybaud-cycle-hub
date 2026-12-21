import { packageWhatsAppUrl } from "@/components/event/EventInquiryCtas";
import { eventTypeBadgeLabel, getSpecialJornada } from "@/lib/specialJornada";
import { isEventDateTbd, DATES_TBD_LABEL } from "@/lib/eventDates";
import { eventRescheduledPresentation } from "@/lib/eventRescheduledPresentation";
import { useEffect, useState } from "react";
import { liveOwnEventIds } from "@/lib/ownEventAccess";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CalendarDays, MapPin, Users, ChevronRight, Heart, MessageCircle,
  ArrowLeft, Bookmark, Plane, Trophy, Bike, LayoutGrid,
} from "lucide-react";
import logo from "@/assets/logo.png";
import BottomNav from "@/components/BottomNav";
import { useAlumnoSession } from "@/hooks/useAlumnoSession";
import { useEventFavorites } from "@/hooks/useEventFavorites";
import { formatPrice } from "@/lib/currency";
import { getEventPriceDisplay } from "@/lib/eventPricing";

interface Event {
  id: string;
  title: string;
  description: string | null;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  type: string;
  is_active: boolean;
  visible_to_students: boolean;
  image_url: string | null;
  location: string | null;
  price: number | null;
  currency: string;
  duration_days: number | null;
  duration_nights: number | null;
  max_capacity: number | null;
  spots_taken: number;
  level: string | null;
  metadata: any;
  estado_publicacion?: string;
  waitlist_habilitada?: boolean;
  packages_min_price?: number | null;
}


type TabFilter = "todos" | "escuela" | "carreras" | "viajes" | "mis_eventos" | "favoritos";

const escuelaTypes = ["record_hora", "otro"];
const carreraTypes = ["carrera"];
const viajesTypes = ["camp", "viaje"];

const typeLabels: Record<string, string> = {
  record_hora: "Record",
  camp: "Camp",
  carrera: "Carrera",
  otro: "Evento",
  viaje: "Viaje",
};

const typeBadgeColors: Record<string, string> = {
  camp: "bg-emerald-500/90 text-white",
  viaje: "bg-violet-500/90 text-white",
  carrera: "bg-orange-500/90 text-white",
  record_hora: "bg-sky-500/90 text-white",
  otro: "bg-muted text-muted-foreground",
};

const placeholderImages: Record<string, string> = {
  camp: "https://images.unsplash.com/photo-1541625602330-2277a4c46182?w=600&h=400&fit=crop",
  viaje: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&h=400&fit=crop",
  carrera: "https://images.unsplash.com/photo-1517649763962-0c623066013b?w=600&h=400&fit=crop",
  record_hora: "https://images.unsplash.com/photo-1534787238916-9ba6764efd4f?w=600&h=400&fit=crop",
  otro: "https://images.unsplash.com/photo-1571188654248-7a89213915f7?w=600&h=400&fit=crop",
};

/* ─── Category Icon Button ─── */
const CategoryIcon = ({
  icon, label, active, badge: badgeText, onClick,
}: {
  icon: React.ReactNode; label: string; active?: boolean; badge?: string; onClick: () => void;
}) => (
  <button onClick={onClick} className="flex flex-col items-center gap-1.5 min-w-[64px] group">
    <div className="relative">
      <div
        className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-200 ${
          active
            ? "bg-primary/20 border-2 border-primary shadow-[0_0_12px_hsl(27_90%_55%/0.3)]"
            : "bg-muted/60 border border-border/50 group-hover:border-primary/40 group-hover:bg-muted"
        }`}
      >
        <div className={`transition-colors ${active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"}`}>
          {icon}
        </div>
      </div>
      {badgeText && (
        <span className="absolute -top-1 -right-1 bg-accent text-accent-foreground text-[8px] font-heading font-bold px-1.5 py-0.5 rounded-full leading-none">
          {badgeText}
        </span>
      )}
    </div>
    <span className={`text-[10px] font-heading font-medium transition-colors text-center leading-tight ${active ? "text-primary" : "text-muted-foreground"}`}>
      {label}
    </span>
  </button>
);

/* ─── Reservation status helpers ─── */
const getReservationBadge = (estado: string | undefined) => {
  if (!estado) return null;
  switch (estado) {
    case "pago_confirmado":
    case "pago_validado":
    case "reserva_confirmada":
      return { label: "Confirmado", className: "bg-emerald-500 text-white" };
    case "pendiente_verificacion":
    case "pago_informado":
    case "reserva_pendiente":
      return { label: "Pendiente", className: "bg-amber-500 text-white" };
    case "solicitud_enviada":
      return { label: "Solicitud enviada", className: "bg-sky-500 text-white" };
    case "cancelada":
    case "rechazada":
      return null; // Don't show badge for cancelled/rejected
    default:
      return { label: "Reservado", className: "bg-primary text-primary-foreground" };
  }
};

/* ─── Event Card ─── */
const EventCard = ({
  event, onClick, isFavorite, onToggleFavorite, reservationStatus, isParticipant,
}: {
  event: Event; onClick: () => void; isFavorite: boolean;
  onToggleFavorite: () => void; reservationStatus?: string; isParticipant?: boolean;
}) => {
  const priceDisplay = getEventPriceDisplay(event);
  const rescheduled = eventRescheduledPresentation(event.id);
  const spotsLeft = event.max_capacity != null ? event.max_capacity - event.spots_taken : null;
  const d = new Date(event.date + "T12:00:00");
  const dateStr = rescheduled ? rescheduled.shortDate : isEventDateTbd(event.metadata)
    ? DATES_TBD_LABEL
    : d.toLocaleDateString("es-AR", { day: "numeric", month: "short" });
  const hasReservation = !!reservationStatus;
  const resBadge = getReservationBadge(reservationStatus);
  const eventNature: string = event.metadata?.event_nature || "propio_con_reserva";
  const isInformative = eventNature === "propio_informativo" || eventNature === "externo_informativo";
  const isInscriptionOnly = eventNature === "propio_solo_inscripcion";
  const specialJornada = getSpecialJornada(event.metadata);
  // Vínculo real del alumno con el evento (reserva o participación registrada)
  const hasUserLink = hasReservation || !!isParticipant;
  // Evento pasado: ya pasó la fecha de fin (o la fecha única si no hay end_date)
  const todayStr = new Date().toISOString().slice(0, 10);
  const isPast = (event.end_date || event.date) < todayStr;

  return (
    <div
      className="group rounded-2xl overflow-hidden bg-card border border-border/50 shadow-sm hover:shadow-md transition-all cursor-pointer"
      onClick={onClick}
    >
      {/* Image */}
      <div className="relative aspect-[4/3] overflow-hidden">
        <img
          src={event.image_url || placeholderImages[event.type] || placeholderImages.otro}
          alt={rescheduled?.title || event.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
          onError={(e) => {
            const fb = placeholderImages[event.type] || placeholderImages.otro;
            if (e.currentTarget.src !== fb) e.currentTarget.src = fb;
          }}
        />
        {event.image_url && event.metadata?.image_credit && (
          <span className="absolute bottom-1 right-1 left-1 z-10 truncate rounded bg-background/70 px-1.5 py-0.5 text-[9px] leading-tight text-foreground/80 text-right">
            {event.metadata.image_credit}
          </span>
        )}
        {/* Favorite heart */}
        <button
          onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }}
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-background/70 backdrop-blur-sm flex items-center justify-center transition-colors hover:bg-background/90"
        >
          <Heart className={`w-4 h-4 transition-colors ${isFavorite ? "fill-red-500 text-red-500" : "text-foreground/70"}`} />
        </button>

        {/* Type badge top-left */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1">
          {rescheduled && <Badge className="text-[9px] font-heading px-2 py-0.5 bg-primary text-primary-foreground">{rescheduled.status}</Badge>}
          <span className={`text-[9px] font-heading uppercase tracking-wider px-2 py-0.5 rounded-full font-semibold shadow-sm ${typeBadgeColors[event.type] || typeBadgeColors.otro}`}>
            {eventTypeBadgeLabel(event.metadata, typeLabels[event.type] || event.type)}
          </span>
          {event.estado_publicacion === "proximamente" && (
            <span className="text-[9px] font-heading uppercase tracking-wider px-2 py-0.5 rounded-full font-semibold shadow-sm bg-primary text-primary-foreground">
              Próximamente
            </span>
          )}
          {event.estado_publicacion === "agotado" && (
            <span className="text-[9px] font-heading uppercase tracking-wider px-2 py-0.5 rounded-full font-semibold shadow-sm bg-red-500 text-white">
              Agotado
            </span>
          )}
        </div>

        {/* Reservation badge bottom-left */}
        {hasReservation && resBadge && (
          <div className="absolute bottom-2.5 left-2.5">
            <Badge className={`text-[9px] font-heading uppercase tracking-wider px-2 py-0.5 shadow-lg ${resBadge.className}`}>
              {resBadge.label}
            </Badge>
          </div>
        )}
        {/* Participación sin reserva (ej: Record con check-in) */}
        {!hasReservation && isParticipant && (
          <div className="absolute bottom-2.5 left-2.5">
            <Badge className={`text-[9px] font-heading uppercase tracking-wider px-2 py-0.5 shadow-lg ${isPast ? "bg-muted text-muted-foreground" : "bg-emerald-500 text-white"}`}>
              {isPast ? "Participaste" : "Inscripto"}
            </Badge>
          </div>
        )}

        {/* Duration pill bottom-right */}
        {event.duration_days && (
          <div className="absolute bottom-2.5 right-2.5">
            <span className="bg-black/60 backdrop-blur-sm text-white text-[9px] font-heading px-2 py-0.5 rounded-full">
              {event.duration_days}D{event.duration_nights ? ` / ${event.duration_nights}N` : ""}
            </span>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-3 space-y-1.5">
        <h3 className="font-heading font-semibold text-sm text-foreground leading-tight line-clamp-2">
          {rescheduled?.title || event.title}
        </h3>

        <div className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CalendarDays className="w-3 h-3 text-primary shrink-0" />
            {dateStr}
          </span>
          {event.location && (
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <MapPin className="w-3 h-3 text-primary shrink-0" />
              <span className="truncate">{event.location}</span>
            </span>
          )}
        </div>

        {/* Level & Spots */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {event.level && (
            <span className="text-[9px] font-heading uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
              {event.level}
            </span>
          )}
          {!rescheduled && spotsLeft != null && (
            <span className="flex items-center gap-1 text-[9px] text-muted-foreground">
              <Users className="w-3 h-3" />
              {spotsLeft > 0 ? `${spotsLeft} cupos` : "Agotado"}
            </span>
          )}
        </div>

        {/* Price + CTA */}
        <div className="flex flex-col gap-1.5 pt-1.5 border-t border-border/50">
          {priceDisplay.mode === "con_valor" && priceDisplay.price != null ? (
            <div>
              <p className="text-[9px] text-muted-foreground">Desde</p>
              <p className="text-base font-bold font-heading text-primary leading-none">
                {formatPrice(priceDisplay.price, priceDisplay.currency)}
              </p>
            </div>
          ) : priceDisplay.mode === "gratuito" ? (
            <span className="text-[11px] text-muted-foreground">Gratuito</span>
          ) : (
            <span />
          )}
          {specialJornada && !rescheduled && !isPast ? (
            <Button size="sm" variant="gold" className="w-full text-[11px] h-8 px-2.5"
              onClick={(e) => { e.stopPropagation(); window.location.assign(specialJornada.path); }}
              aria-label={`Inscribirme: ${event.title}`}>
              Inscribirme <ChevronRight className="w-3 h-3 ml-0.5" />
            </Button>
          ) : !rescheduled && !hasUserLink && !isPast && Array.isArray(event.metadata?.inquiry_ctas) && event.metadata.inquiry_ctas.length > 0 ? (
            <Button asChild size="sm" variant="gold" className="w-full text-[11px] h-8 px-2.5">
              <a
                href={packageWhatsAppUrl(event.title)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                aria-label={`Consultar por WhatsApp: ${event.title}`}
              >
                <MessageCircle className="w-3.5 h-3.5 mr-1" /> Consultar
              </a>
            </Button>
          ) : (
          <Button
            size="sm"
            variant={hasUserLink ? "outline" : priceDisplay.mode === "con_valor" ? "gold" : "outline"}
            className="w-full text-[11px] h-8 px-2.5"
            onClick={(e) => {
              e.stopPropagation();
              const isWaitlistState =
                event.estado_publicacion === "proximamente" ||
                event.estado_publicacion === "agotado";
              if (!rescheduled && isWaitlistState && event.waitlist_habilitada) {
                window.location.href = `/eventos/${event.id}/lista-espera`;
                return;
              }
              onClick();
            }}
          >
            {rescheduled ? (hasUserLink ? "Ver estado" : "Ver detalle")
              : (event.estado_publicacion === "proximamente" || event.estado_publicacion === "agotado") && event.waitlist_habilitada
              ? "Anotarme"
              : event.estado_publicacion === "agotado"
              ? "Agotado"
              : hasUserLink
              ? (isPast ? "Ver resultado" : "Ver estado")
              : isPast ? "Finalizado"
              : isInformative ? "Ver info"
              : isInscriptionOnly ? "Inscribirme"
              : Array.isArray(event.metadata?.inquiry_ctas) && event.metadata.inquiry_ctas.length > 0 ? "Ver opciones"
              : priceDisplay.mode === "con_valor" ? "Reservar"
              : "Ver detalle"}
            <ChevronRight className="w-3 h-3 ml-0.5" />
          </Button>
          )}
        </div>
      </div>
    </div>
  );
};

/* ─── Featured Banner Carousel ─── */
const FeaturedBanner = ({
  events, onSelect, isFavorite, onToggleFavorite,
}: {
  events: Event[]; onSelect: (id: string) => void;
  isFavorite: (id: string) => boolean; onToggleFavorite: (id: string) => void;
}) => {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (events.length <= 1) return;
    const interval = setInterval(() => setCurrent((p) => (p + 1) % events.length), 5000);
    return () => clearInterval(interval);
  }, [events.length]);

  if (events.length === 0) return null;
  const ev = events[current];
  const rescheduled = eventRescheduledPresentation(ev.id);

  return (
    <div className="relative rounded-2xl overflow-hidden cursor-pointer group" onClick={() => onSelect(ev.id)}>
      <div className="aspect-[4/3] md:aspect-[21/9]">
        <img
          src={ev.image_url || placeholderImages[ev.type] || placeholderImages.otro}
          alt={rescheduled?.title || ev.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); onToggleFavorite(ev.id); }}
        className="absolute top-3 right-3 w-9 h-9 rounded-full bg-background/60 backdrop-blur-sm flex items-center justify-center hover:bg-background/80 transition-colors"
      >
        <Heart className={`w-5 h-5 ${isFavorite(ev.id) ? "fill-red-500 text-red-500" : "text-white/80"}`} />
      </button>
      <div className="absolute bottom-0 left-0 right-0 p-4 space-y-1">
        <Badge className="bg-primary text-primary-foreground text-[10px] font-heading uppercase">{rescheduled?.status || "Destacado"}</Badge>
        <h2 className="text-foreground font-heading font-bold text-lg leading-tight">{rescheduled?.title || ev.title}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground/80 text-xs">
          {ev.location && (
            <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {ev.location}</span>
          )}
          <span className="flex items-center gap-1">
            <CalendarDays className="w-3 h-3" />
            {rescheduled?.shortDate || new Date(ev.date + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" })}
          </span>
        </div>
      </div>
      {events.length > 1 && (
        <div className="absolute bottom-2 right-4 flex gap-1.5">
          {events.map((_, i) => (
            <button
              key={i}
              onClick={(e) => { e.stopPropagation(); setCurrent(i); }}
              className={`w-2 h-2 rounded-full transition-all ${i === current ? "bg-primary w-5" : "bg-white/50"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/* ─── Main Content ─── */
/** `ownOnly`: mensualidad pendiente — muestra solo las reservas vigentes propias, sin catálogo ni inscripciones nuevas. */
export const EventosContent = ({ ownOnly = false }: { ownOnly?: boolean } = {}) => {
  const navigate = useNavigate();
  const { alumno } = useAlumnoSession();
  const { isFavorite, toggleFavorite, favoriteIds } = useEventFavorites(alumno?.id || null);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabFilter>("todos");
  const [reservations, setReservations] = useState<Record<string, string>>({});
  const [liveOwnIds, setLiveOwnIds] = useState<Set<string>>(new Set());
  const [participantEventIds, setParticipantEventIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("events")
        .select("*")
        .eq("is_active", true)
        .eq("visible_to_students", true)
        .in("estado_publicacion", ["proximamente", "publicado", "agotado", "cerrado"])
        .order("date", { ascending: true });
      if (!data || data.length === 0) { setEvents([]); setLoading(false); return; }

      // Traer precio mínimo de paquetes activos por evento (resolviendo etapa vigente)
      const eventIds = data.map((e: any) => e.id);
      const { data: pkgs } = await supabase
        .from("event_packages" as any)
        .select("id, event_id, precio, currency, activo")
        .in("event_id", eventIds)
        .eq("activo", true);
      const pkgList = (pkgs as any[]) || [];
      const { fetchPriceStages, resolveActivePrice } = await import("@/lib/priceStages");
      const stagesMap = await fetchPriceStages(pkgList.map((p) => p.id));
      const minByEvent: Record<string, number> = {};
      pkgList.forEach((p) => {
        const resolved = resolveActivePrice(Number(p.precio) || 0, p.currency || "ARS", stagesMap[p.id]);
        const price = resolved.precio;
        const cur = minByEvent[p.event_id];
        if (price > 0 && (cur == null || price < cur)) minByEvent[p.event_id] = price;
      });


      const enriched = data.map((e: any) => ({ ...e, packages_min_price: minByEvent[e.id] ?? null }));
      setEvents(enriched as unknown as Event[]);
      setLoading(false);
    })();
  }, []);


  useEffect(() => {
    if (!alumno) return;
    supabase
      .from("event_reservations")
      .select("event_id, estado, reservation_status, cancelled_at")
      .eq("alumno_id", alumno.id)
      .then(({ data }) => {
        if (data) {
          const map: Record<string, string> = {};
          data.forEach((r: any) => {
            // Use new reservation_status if available, fall back to estado
            map[r.event_id] = r.reservation_status || r.estado;
          });
          setReservations(map);
          setLiveOwnIds(liveOwnEventIds(data as any));
        }
      });

    // Vínculo adicional vía event_participants (check-in / participación directa, ej: Record).
    // Sirve para incluir en "Mis eventos" cualquier evento donde el alumno participó
    // aunque no haya pasado por el flujo de reserva.
    if (alumno.email) {
      supabase
        .from("event_participants")
        .select("event_id")
        .eq("email", alumno.email.toLowerCase().trim())
        .then(({ data }) => {
          if (data) {
            const ids = new Set<string>();
            data.forEach((p: any) => { if (p.event_id) ids.add(p.event_id); });
            setParticipantEventIds(ids);
          }
        });
    }
  }, [alumno]);

  const today = new Date().toISOString().slice(0, 10);
  // Un evento sigue "vigente" mientras no haya pasado su fecha de fin (o su fecha única si no tiene end_date)
  const upcoming = events.filter((e) => e.estado_publicacion === "proximamente" || e.estado_publicacion === "agotado" || (e.end_date || e.date) >= today);
  const reservedEventIds = new Set(Object.keys(reservations));
  // "Mis eventos" = todo evento donde el alumno tiene vínculo real (reserva o participación),
  // sin filtrar por fecha. Aplica a TODOS los tipos: carreras, viajes, camps, Record, etc.
  const myEventIds = new Set<string>([...reservedEventIds, ...participantEventIds]);

  const filtered = ownOnly ? events.filter((e) => liveOwnIds.has(e.id)) : (tab === "mis_eventos" ? events : upcoming).filter((e) => {
    if (tab === "escuela" && !escuelaTypes.includes(e.type)) return false;
    if (tab === "carreras" && !carreraTypes.includes(e.type)) return false;
    if (tab === "viajes" && !viajesTypes.includes(e.type)) return false;
    if (tab === "mis_eventos" && !myEventIds.has(e.id)) return false;
    if (tab === "favoritos" && !favoriteIds.has(e.id)) return false;
    return true;
  });

  const featured = upcoming
    .filter((e) => viajesTypes.includes(e.type) || (e.image_url && e.price))
    .slice(0, 5);

  const categories: { key: TabFilter; label: string; icon: React.ReactNode }[] = [
    { key: "todos", label: "Todos", icon: <LayoutGrid className="w-5 h-5" /> },
    { key: "escuela", label: "Escuela", icon: <Bike className="w-5 h-5" /> },
    { key: "carreras", label: "Carreras", icon: <Trophy className="w-5 h-5" /> },
    { key: "viajes", label: "Viajes", icon: <Plane className="w-5 h-5" /> },
    { key: "mis_eventos", label: "Mis eventos", icon: <Bookmark className="w-5 h-5" /> },
    { key: "favoritos", label: "Favoritos", icon: <Heart className="w-5 h-5" /> },
  ];

  return (
    <div className="w-full max-w-lg mx-auto space-y-5 animate-fade-in pb-4">
      {ownOnly ? (
        <div className="pt-2">
          <h1 className="text-2xl font-heading font-bold text-foreground">Mis reservas</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Podés gestionar tus reservas vigentes. Para ver el resto de los eventos, regularizá tu mensualidad.</p>
        </div>
      ) : (<>
      <div className="pt-2">
        <h1 className="text-2xl font-heading font-bold text-foreground">Eventos</h1>
        <p className="text-xs text-muted-foreground mt-0.5">Encontrá tu próxima experiencia</p>
      </div>
      <Button variant="outline" className="w-full min-h-12 whitespace-normal" onClick={() => navigate("/san-luis-2027")}>San Luis · Enero 2027 · Reservar mi lugar <ChevronRight className="h-4 w-4 shrink-0" /></Button>
      <button type="button" onClick={() => navigate("/mundial-uci")} className="w-full text-left text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"><Trophy className="h-3.5 w-3.5 text-primary" />Mundial UCI Gran Fondo 2027 · Novedades <ChevronRight className="h-3 w-3" /></button>

      <div className="flex justify-between px-1 overflow-x-auto overflow-y-visible no-scrollbar py-1">
        {categories.map((c) => (
          <CategoryIcon key={c.key} icon={c.icon} label={c.label} active={tab === c.key} onClick={() => setTab(c.key)} />
        ))}
      </div>

      </>)}

      {loading ? (
        <div className="text-center text-muted-foreground animate-pulse py-12">Cargando...</div>
      ) : (
        <>
          {!ownOnly && tab === "todos" && featured.length > 0 && (
            <FeaturedBanner events={featured} onSelect={(id) => navigate(`/eventos/${id}`)} isFavorite={isFavorite} onToggleFavorite={toggleFavorite} />
          )}

          {filtered.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <p className="text-muted-foreground text-sm">
                {ownOnly ? "No encontramos reservas vigentes." : tab === "mis_eventos" ? "Aún no reservaste ningún evento."
                  : tab === "favoritos" ? "No tenés eventos favoritos."
                  : "No hay eventos disponibles."}
              </p>
              {!ownOnly && (tab === "mis_eventos" || tab === "favoritos") && (
                <Button variant="outline" size="sm" onClick={() => setTab("todos")} className="mt-2">Ver todos los eventos</Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {filtered.map((e) => (
                <EventCard
                  key={e.id}
                  event={e}
                  onClick={() => navigate(`/eventos/${e.id}`)}
                  isFavorite={isFavorite(e.id)}
                  onToggleFavorite={() => toggleFavorite(e.id)}
                  reservationStatus={reservations[e.id]}
                  isParticipant={participantEventIds.has(e.id)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ─── Standalone Page ─── */
const Eventos = () => {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="flex items-center gap-3 px-5 pt-5 pb-2">
        <button onClick={() => navigate(-1)} className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <img src={logo} alt="Ciclismo Reybaud" className="w-8 h-8" />
      </header>
      <main className="flex-1 px-4 pb-24">
        <EventosContent />
      </main>
      <BottomNav activeTab="eventos" />
    </div>
  );
};

export default Eventos;
