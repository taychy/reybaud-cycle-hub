import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPrevSeen } from "@/lib/adminNovelty";
import { NoveltyDot } from "@/components/admin/NoveltyDot";
import {
  Search,
  Plus,
  Pencil,
  Copy,
  Trash2,
  CalendarDays,
  SlidersHorizontal,
  X,
  Users,
  Link2,
  Trophy,
  Wallet,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Calculator,
  Eye,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";


import { Link, useSearchParams } from "react-router-dom";
import { getPublicEventLink, copyToClipboard } from "@/lib/eventLinks";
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
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import EventForm, {
  eventFormFromRow,
  eventFormToPayload,
  type EventFormData,
} from "@/components/admin/EventForm";
import AdminEventReservations from "@/components/admin/AdminEventReservations";
import { isContactEvent } from "@/lib/contactEvent";
import { TripAssistedGestionSlot } from "@/components/admin/TripAssistedSalesPanel";
import EventAnnouncementsManager from "@/components/admin/EventAnnouncementsManager";
import EventSurveyManager from "@/components/admin/EventSurveyManager";
import EventRsvpDashboard from "@/components/admin/EventRsvpDashboard";
import DatePollReport from "@/components/admin/DatePollReport";
import PublicJornadaReport from "@/components/admin/PublicJornadaReport";
import { getSpecialJornada, jornadaPublicUrl } from "@/lib/specialJornada";
import EventRoadbookEditor from "@/components/admin/EventRoadbookEditor";
import { EventFinancePanel } from "@/components/admin/EventFinancePanel";
import EventCostSimulator from "@/components/admin/EventCostSimulator";
import EventPublicationPlaybook from "@/components/admin/EventPublicationPlaybook";
import EventBudgetStartDialog from "@/components/admin/EventBudgetStartDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger, useNavigationTab } from "@/components/ui/tabs";

type EventPanel = "editar" | "gestion" | "finanzas" | "presupuesto" | "asistencia";

const eventPanelLink = (eventId: string, panel: EventPanel) =>
  `/admin/eventos?${new URLSearchParams({ eventId, eventPanel: panel })}`;

/* ─── Type groupings ─── */
type TabFilter = "todos" | "escuela" | "carrera" | "camp_viaje";

const tabGroups: Record<TabFilter, string[]> = {
  todos: [],
  escuela: ["record_hora", "otro"],
  carrera: ["carrera"],
  camp_viaje: ["camp", "viaje"],
};

const tabs: { key: TabFilter; label: string; color: string; bg: string }[] = [
  { key: "todos", label: "Todos", color: "text-foreground", bg: "bg-muted" },
  { key: "escuela", label: "Escuela", color: "text-sky-300", bg: "bg-sky-500/20" },
  { key: "carrera", label: "Carrera", color: "text-orange-300", bg: "bg-orange-500/20" },
  { key: "camp_viaje", label: "Camp / Viaje", color: "text-violet-300", bg: "bg-violet-500/20" },
];

const typeToGroup = (type: string): TabFilter => {
  if (["record_hora", "otro"].includes(type)) return "escuela";
  if (type === "carrera") return "carrera";
  if (["camp", "viaje"].includes(type)) return "camp_viaje";
  return "escuela";
};

const typeDisplayLabels: Record<string, string> = {
  record_hora: "Record",
  otro: "Evento",
  carrera: "Carrera",
  camp: "Camp",
  viaje: "Viaje",
};

const statusLabels: Record<string, { label: string; color: string }> = {
  borrador: { label: "Borrador", color: "border-yellow-500/50 text-yellow-400" },
  publicado: { label: "Publicado", color: "border-emerald-500/50 text-emerald-400" },
  finalizado: { label: "Finalizado", color: "border-muted text-muted-foreground" },
  cancelado: { label: "Cancelado", color: "border-red-500/50 text-red-400" },
};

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
  status: string;
  is_active: boolean;
  visible_to_students: boolean;
  show_public: boolean;
  same_day: boolean;
  is_own_event: boolean;
  image_url: string | null;
  location: string | null;
  price: number | null;
  currency: string;
  duration_days: number | null;
  duration_nights: number | null;
  max_capacity: number | null;
  spots_taken: number;
  level: string | null;
  metadata: Record<string, any>;
  payment_mode?: "cuotas" | "simple";
}

const EventsList = () => {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedEventId = searchParams.get("eventId");
  const linkedPanel = searchParams.get("eventPanel");
  const appliedPanel = useRef<{ eventId: string; panel: EventPanel } | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabFilter>("todos");
  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [publishedFilter, setPublishedFilter] = useState<string>("all");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // Form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [saving, setSaving] = useState(false);
  const [reservationsEvent, setReservationsEvent] = useState<Event | null>(null);
  const [reservationsTab, setReservationsTab] = useNavigationTab<string>("gestionTab", "gestion", ["gestion", "presupuesto", "publicacion"]);
  const [financeEvent, setFinanceEvent] = useState<Event | null>(null);
  const [attendanceEvent, setAttendanceEvent] = useState<Event | null>(null);
  const attendanceJornada = attendanceEvent ? getSpecialJornada(attendanceEvent.metadata) : null;
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [newReservationsByEvent, setNewReservationsByEvent] = useState<Record<string, number>>({});
  const [budgetEvent, setBudgetEvent] = useState<Event | null>(null);
  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [eventsWithBudget, setEventsWithBudget] = useState<Set<string>>(new Set());

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { data } = await supabase.from("admin_profiles").select("role").eq("user_id", session.user.id).maybeSingle();
      if ((data as any)?.role === "super_admin") setIsSuperAdmin(true);
    })();
  }, []);

  const fetchEvents = async () => {
    const { data, error } = await supabase
      .from("events")
      .select("*")
      .order("date", { ascending: false });

    if (!error && data) setEvents(data as unknown as Event[]);
    setLoading(false);
  };

  const fetchBudgets = async () => {
    const { data } = await supabase.from("event_cost_simulations").select("event_id");
    setEventsWithBudget(new Set(((data as any[]) || []).map((r) => r.event_id)));
  };

  // Abre el presupuesto de un evento (por id), buscándolo en la lista actual.
  const openBudget = async (eventId: string) => {
    let ev = events.find((e) => e.id === eventId) || null;
    if (!ev) {
      const { data } = await supabase.from("events").select("*").eq("id", eventId).maybeSingle();
      ev = (data as unknown as Event) || null;
    }
    if (ev) setBudgetEvent(ev);
  };

  useEffect(() => {
    fetchEvents();
    fetchBudgets();
  }, []);


  // Reservas nuevas desde la última visita a "Eventos", agrupadas por evento,
  // para poder detectar en qué evento está la novedad que marca la pelotita del sidebar.
  useEffect(() => {
    (async () => {
      const prev = getPrevSeen("eventos");
      if (!prev) return;
      const { data } = await supabase
        .from("event_reservations")
        .select("event_id")
        .gt("created_at", prev.toISOString());
      const counts: Record<string, number> = {};
      for (const r of ((data as any[]) || [])) {
        if (r.event_id) counts[r.event_id] = (counts[r.event_id] || 0) + 1;
      }
      setNewReservationsByEvent(counts);
    })();
  }, []);

  // The existing sheets can also be opened directly from a URL (including a
  // new browser tab). Resolve the event from the authenticated events list.
  useEffect(() => {
    if (loading) return;
    const previous = appliedPanel.current;
    if (previous?.eventId === linkedEventId && previous?.panel === linkedPanel) return;

    if (previous) {
      switch (previous.panel) {
        case "editar": setFormOpen(false); break;
        case "gestion": setReservationsEvent(null); break;
        case "finanzas": setFinanceEvent(null); break;
        case "presupuesto": setBudgetEvent(null); break;
        case "asistencia": setAttendanceEvent(null); break;
      }
      appliedPanel.current = null;
    }

    if (!linkedEventId || !linkedPanel) return;
    const event = events.find((e) => e.id === linkedEventId);
    if (!event) return;

    switch (linkedPanel) {
      case "editar":
        setEditingEvent(event);
        setFormOpen(true);
        break;
      case "gestion": setReservationsEvent(event); break;
      case "finanzas":
        if (isContactEvent(event.metadata)) return;
        setFinanceEvent(event);
        break;
      case "presupuesto": setBudgetEvent(event); break;
      case "asistencia":
        if (!getSpecialJornada(event.metadata)) return;
        setAttendanceEvent(event);
        break;
      default: return;
    }
    appliedPanel.current = { eventId: linkedEventId, panel: linkedPanel };
  }, [events, loading, linkedEventId, linkedPanel]);

  const closeLinkedPanel = (panel: EventPanel) => {
    if (linkedPanel !== panel) return;
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("eventId");
      next.delete("eventPanel");
      next.delete("gestionTab");
      next.delete("financeTab");
      next.delete("reservationId");
      return next;
    }, { replace: true });
  };

  const closeForm = () => {
    setFormOpen(false);
    closeLinkedPanel("editar");
  };

  /* ─── Filtering + Sorting ─── */
  const filtered = events
    .filter((e) => {
      if (tab !== "todos" && !tabGroups[tab].includes(e.type)) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !e.title.toLowerCase().includes(q) &&
          !(e.location || "").toLowerCase().includes(q)
        )
          return false;
      }
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (publishedFilter === "published" && !e.visible_to_students) return false;
      if (publishedFilter === "unpublished" && e.visible_to_students) return false;
      return true;
    })
    .sort((a, b) => {
      const da = new Date(a.date).getTime();
      const db = new Date(b.date).getTime();
      return sortOrder === "desc" ? db - da : da - db;
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => { setPage(1); }, [tab, search, statusFilter, publishedFilter, sortOrder]);

  /* ─── CRUD ─── */
  const openCreate = () => {
    setEditingEvent(null);
    setFormOpen(true);
  };

  const openEdit = (ev: Event) => {
    setEditingEvent(ev);
    setFormOpen(true);
  };

  const duplicateEvent = async (ev: Event) => {
    const { id, spots_taken, ...rest } = ev;
    const { error } = await supabase.from("events").insert({
      ...rest,
      title: `${ev.title} (copia)`,
      spots_taken: 0,
      status: "borrador",
    } as any);
    if (error) {
      toast({ title: "Error", description: "No se pudo duplicar.", variant: "destructive" });
    } else {
      toast({ title: "Duplicado", description: "Evento duplicado correctamente." });
      fetchEvents();
    }
  };

  const deleteEvent = async (id: string) => {
    const { error } = await supabase.from("events").delete().eq("id", id);
    if (error) {
      toast({ title: "Error", description: "No se pudo eliminar.", variant: "destructive" });
    } else {
      toast({ title: "Eliminado" });
      fetchEvents();
    }
  };

  const saveEvent = async (formData: EventFormData) => {
    if (!formData.title || !formData.date) {
      toast({ title: "Faltan datos", description: "Título y fecha son obligatorios.", variant: "destructive" });
      return;
    }
    setSaving(true);

    const payload = eventFormToPayload(formData);

    let error;
    if (editingEvent) {
      // Preserve installments mirror (managed by EventInstallmentsEditor) to avoid
      // overwriting with stale form state when the user clicks "Guardar cambios".
      const { data: freshEv } = await supabase
        .from("events")
        .select("metadata")
        .eq("id", editingEvent.id)
        .maybeSingle();
      const freshMeta = (freshEv?.metadata as Record<string, any>) || {};
      const mergedMeta = {
        ...(payload.metadata as Record<string, any> || {}),
        installments: freshMeta.installments ?? (payload.metadata as any)?.installments,
        installments_enabled: freshMeta.installments_enabled ?? (payload.metadata as any)?.installments_enabled,
        // Checklist del playbook se guarda aparte: no pisarlo con el estado del formulario.
        publication_checklist: freshMeta.publication_checklist ?? (payload.metadata as any)?.publication_checklist,
      };
      ({ error } = await supabase.from("events").update({ ...(payload as any), metadata: mergedMeta, updated_at: new Date().toISOString() }).eq("id", editingEvent.id));
    } else {
      ({ error } = await supabase.from("events").insert(payload as any));
    }

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      toast({ title: editingEvent ? "Actualizado" : "Creado" });
      closeForm();
      fetchEvents();
    }
    setSaving(false);
  };

  /* ─── Badge color by group ─── */
  const typeBadge = (type: string) => {
    const group = typeToGroup(type);
    const t = tabs.find((t) => t.key === group);
    return (
      <span className={`text-[10px] font-heading uppercase tracking-wider px-2 py-0.5 rounded-full ${t?.bg || "bg-muted"} ${t?.color || "text-foreground"}`}>
        {typeDisplayLabels[type] || type}
      </span>
    );
  };

  const activeFilters = statusFilter !== "all" || publishedFilter !== "all";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold uppercase tracking-wider">Eventos</h1>
          <p className="text-sm text-muted-foreground">{events.length} eventos en total</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setBudgetDialogOpen(true)} className="gap-2">
            <Calculator className="w-4 h-4" /> Crear presupuesto
          </Button>
          <Button variant="gold" onClick={openCreate} className="gap-2">
            <Plus className="w-4 h-4" /> Nuevo Evento
          </Button>
        </div>
      </div>

      {/* Tab Filters */}
      <div className="flex gap-2 flex-wrap">
        {tabs.map((t) => {
          const isActive = tab === t.key;
          const count = t.key === "todos"
            ? events.length
            : events.filter((e) => tabGroups[t.key].includes(e.type)).length;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2.5 rounded-xl text-sm font-heading font-semibold transition-all flex items-center gap-2 ${
                isActive
                  ? `${t.bg} ${t.color} ring-1 ring-current shadow-md`
                  : "bg-card/50 text-muted-foreground hover:bg-card border border-border/50"
              }`}
            >
              {t.label}
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${isActive ? "bg-white/10" : "bg-muted"}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + Sort + Filters toggle */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre o ubicación..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={sortOrder} onValueChange={(v) => setSortOrder(v as "desc" | "asc")}>
          <SelectTrigger className="w-44 shrink-0"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="desc">Fecha (más reciente)</SelectItem>
            <SelectItem value="asc">Fecha (más antigua)</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant={activeFilters ? "default" : "outline"}
          size="icon"
          onClick={() => setShowFilters(!showFilters)}
          className="relative"
        >
          <SlidersHorizontal className="w-4 h-4" />
          {activeFilters && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-primary" />
          )}
        </Button>
      </div>

      {/* Secondary Filters */}
      {showFilters && (
        <div className="flex flex-wrap gap-3 items-end p-4 rounded-lg bg-card/50 border border-border/50">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Estado</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="borrador">Borrador</SelectItem>
                <SelectItem value="publicado">Publicado</SelectItem>
                <SelectItem value="finalizado">Finalizado</SelectItem>
                <SelectItem value="cancelado">Cancelado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Visible en app</Label>
            <Select value={publishedFilter} onValueChange={setPublishedFilter}>
              <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="published">Visible</SelectItem>
                <SelectItem value="unpublished">Oculto</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {activeFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setStatusFilter("all"); setPublishedFilter("all"); }}
              className="text-xs gap-1"
            >
              <X className="w-3 h-3" /> Limpiar
            </Button>
          )}
        </div>
      )}

      {/* Events List */}
      {loading ? (
        <div className="text-center text-muted-foreground animate-pulse py-8">Cargando...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center text-muted-foreground py-12">
          <CalendarDays className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">No hay eventos que coincidan.</p>
        </div>
      ) : (
        <>
        <div className="space-y-2">
          {pageItems.map((ev) => {
            const d = new Date(ev.date + "T12:00:00");
            const dateStr = d.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" });
            const endDateStr = ev.end_date && ev.end_date !== ev.date
              ? new Date(ev.end_date + "T12:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })
              : null;

            // Combined status badge
            let combinedLabel = "";
            let combinedClass = "";
            if (ev.status === "publicado") {
              if (ev.visible_to_students) {
                combinedLabel = "Publicado y visible";
                combinedClass = "border-emerald-500/50 text-emerald-400 bg-emerald-500/10";
              } else {
                combinedLabel = "Publicado · oculto";
                combinedClass = "border-emerald-500/40 text-emerald-300/80";
              }
            } else if (ev.status === "finalizado") {
              combinedLabel = `Finalizado · ${ev.visible_to_students ? "visible" : "oculto"}`;
              combinedClass = "border-muted text-muted-foreground";
            } else if (ev.status === "cancelado") {
              combinedLabel = `Cancelado · ${ev.visible_to_students ? "visible" : "oculto"}`;
              combinedClass = "border-red-500/50 text-red-400";
            } else {
              combinedLabel = `Borrador · ${ev.visible_to_students ? "visible" : "oculto"}`;
              combinedClass = "border-yellow-500/50 text-yellow-400";
            }

            return (
              <div
                key={ev.id}
                className="glass-card rounded-lg p-4 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                {/* Info */}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {(newReservationsByEvent[ev.id] || 0) > 0 && <NoveltyDot title="Reservas nuevas" />}
                    <h3 className="font-semibold text-sm">{ev.title}</h3>
                    {typeBadge(ev.type)}
                    {(newReservationsByEvent[ev.id] || 0) > 0 && (
                      <Link
                        replace to={eventPanelLink(ev.id, "gestion")}
                        className="text-[10px] font-semibold rounded-full px-2 py-0.5 border border-destructive/50 text-destructive bg-destructive/10 hover:bg-destructive/20 transition-colors"
                      >
                        {newReservationsByEvent[ev.id]} reserva{newReservationsByEvent[ev.id] > 1 ? "s" : ""} nueva{newReservationsByEvent[ev.id] > 1 ? "s" : ""}
                      </Link>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <CalendarDays className="w-3 h-3" /> {dateStr}{endDateStr ? ` → ${endDateStr}` : ""}
                    </span>
                    {ev.location && <span>· {ev.location}</span>}
                  </div>
                </div>

                {/* Combined status */}
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline" className={`text-[10px] ${combinedClass}`}>
                    {combinedLabel}
                  </Badge>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="outline" size="sm" asChild>
                    <Link replace to={eventPanelLink(ev.id, "editar")}>
                      <Pencil className="w-3.5 h-3.5 mr-1.5" /> Editar
                    </Link>
                  </Button>
                  {getSpecialJornada(ev.metadata) && (
                    <Button variant="outline" size="sm" asChild>
                      <Link replace to={eventPanelLink(ev.id, "asistencia")}>
                        <Users className="w-3.5 h-3.5 mr-1.5" /> Asistencia
                      </Link>
                    </Button>
                  )}
                  <Button variant="outline" size="sm" asChild>
                    <a href={getPublicEventLink(ev.id)} target="_blank" rel="noopener noreferrer">Ver</a>
                  </Button>
                  <DropdownMenu open={openMenuId === ev.id} onOpenChange={(open) => setOpenMenuId(open ? ev.id : null)}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="icon" className="h-9 w-9">
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem asChild>
                        <Link replace to={eventPanelLink(ev.id, "gestion")} onClick={() => setOpenMenuId(null)}>
                          <Users className="w-4 h-4 mr-2" /> Gestión
                        </Link>
                      </DropdownMenuItem>
                      {!isContactEvent(ev.metadata) && <DropdownMenuItem asChild>
                        <Link replace to={eventPanelLink(ev.id, "finanzas")} onClick={() => setOpenMenuId(null)}>
                          <Wallet className="w-4 h-4 mr-2" /> Finanzas
                        </Link>
                      </DropdownMenuItem>}
                      <DropdownMenuItem asChild>
                        <Link replace to={eventPanelLink(ev.id, "presupuesto")} onClick={() => setOpenMenuId(null)}>
                          <Calculator className="w-4 h-4 mr-2" />
                          {eventsWithBudget.has(ev.id) ? "Ver presupuesto" : "Crear presupuesto"}
                        </Link>
                      </DropdownMenuItem>
                      {ev.type === "record_hora" && (
                        <DropdownMenuItem asChild>
                          <Link to={`/admin/eventos/participantes?eventId=${ev.id}`} onClick={() => setOpenMenuId(null)}>
                            <Trophy className="w-4 h-4 mr-2" /> Participantes y resultados
                          </Link>
                        </DropdownMenuItem>
                      )}
                      {(ev.type === "camp" || ev.type === "viaje") && (
                        <DropdownMenuItem asChild>
                          <Link to={`/admin/eventos/testeo-tecnico?eventId=${ev.id}`} onClick={() => setOpenMenuId(null)}>
                            <ClipboardList className="w-4 h-4 mr-2" /> Testeo técnico
                          </Link>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem asChild>
                        {(ev as any).estado_publicacion === "borrador" || !ev.is_active ? (
                          <Link to={`/eventos/${ev.id}`} onClick={() => setOpenMenuId(null)}>
                            <Eye className="w-4 h-4 mr-2" /> Vista previa (solo admin)
                          </Link>
                        ) : (
                          <a href={`/eventos/${ev.id}`} target="_blank" rel="noopener noreferrer">
                            <Eye className="w-4 h-4 mr-2" /> Ver landing
                          </a>
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link to={`/admin/eventos/${ev.id}/lista-espera`} onClick={() => setOpenMenuId(null)}>
                          <ClipboardList className="w-4 h-4 mr-2" /> Lista de espera
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={async () => {
                          const url = getPublicEventLink(ev.id);
                          const ok = await copyToClipboard(url);
                          toast({
                            title: ok ? "Link copiado" : "No se pudo copiar",
                            description: ok ? url : "Copialo manualmente desde el detalle del evento.",
                          });
                        }}
                      >
                        <Link2 className="w-4 h-4 mr-2" /> Copiar link público
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => duplicateEvent(ev)}>
                        <Copy className="w-4 h-4 mr-2" /> Duplicar evento
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <DropdownMenuItem
                            onSelect={(e) => e.preventDefault()}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 className="w-4 h-4 mr-2" /> Eliminar evento
                          </DropdownMenuItem>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>¿Eliminar "{ev.title}"?</AlertDialogTitle>
                            <AlertDialogDescription>Esta acción no se puede deshacer.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={() => deleteEvent(ev.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                              Eliminar
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground">
              Página {currentPage} de {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
        </>
      )}

      {/* Create / Edit Sheet – wide right-side drawer */}
      <Sheet open={formOpen} onOpenChange={(open) => open ? setFormOpen(true) : closeForm()}>
        <SheetContent side="right" className="w-full sm:max-w-3xl lg:max-w-4xl xl:max-w-5xl overflow-y-auto">
          <SheetHeader className="pb-2">
            <SheetTitle className="font-heading uppercase tracking-wider">
              {editingEvent ? "Editar Evento" : "Nuevo Evento"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Formulario de creación y edición de eventos
            </SheetDescription>
          </SheetHeader>

          <EventForm
            key={editingEvent?.id || "new"}
            initialData={editingEvent ? eventFormFromRow(editingEvent) : undefined}
            isEditing={!!editingEvent}
            eventId={editingEvent?.id}
            saving={saving}
            onSave={saveEvent}
            onCancel={closeForm}
            onDuplicate={editingEvent ? () => { duplicateEvent(editingEvent); closeForm(); } : undefined}
            onDelete={editingEvent ? () => { deleteEvent(editingEvent.id); closeForm(); } : undefined}
          />
        </SheetContent>
      </Sheet>

      {/* Reservations Sheet – full-width drawer */}
      <Sheet
        open={!!reservationsEvent}
        onOpenChange={(open) => {
          if (!open) {
            setReservationsEvent(null);
            closeLinkedPanel("gestion");
            fetchBudgets();
          }
        }}
      >
        <SheetContent side="bottom" className="h-[95vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="pb-2">
            <SheetTitle className="font-heading uppercase tracking-wider text-xl">
              {reservationsEvent?.metadata?.rsvp_enabled === true ? "Asistencia" : "Reservas"} — {reservationsEvent?.title}
            </SheetTitle>
            <SheetDescription className="sr-only">Panel de gestión de reservas del evento</SheetDescription>
          </SheetHeader>
          {reservationsEvent && (
            <Tabs navigation={{ param: "gestionTab", defaultValue: "gestion" }} value={reservationsTab} onValueChange={setReservationsTab} className="pb-8">
              <TabsList>
                <TabsTrigger value="gestion">Gestión</TabsTrigger>
                <TabsTrigger value="presupuesto" className="gap-1.5">
                  <Calculator className="w-3.5 h-3.5" /> Presupuesto
                </TabsTrigger>
                {["camp", "viaje"].includes(String((reservationsEvent as any).type)) && (
                  <TabsTrigger value="publicacion">Estado de publicación</TabsTrigger>
                )}
              </TabsList>
              {["camp", "viaje"].includes(String((reservationsEvent as any).type)) && (
                <TabsContent value="publicacion" className="pt-4">
                  <EventPublicationPlaybook
                    eventId={reservationsEvent.id}
                    onNavigate={(link) => {
                      if (link === "presupuesto") setReservationsTab("presupuesto");
                      else if (link === "gestion") setReservationsTab("gestion");
                      else if (link === "editar") openEdit(reservationsEvent);
                    }}
                  />
                </TabsContent>
              )}
              <TabsContent value="gestion" className="pt-4">
                <div className="space-y-6">
                  {reservationsEvent.metadata?.assisted_sale?.enabled === true && (
                    <TripAssistedGestionSlot key={reservationsEvent.id} slot="primary" eventId={reservationsEvent.id} />
                  )}
                  <DatePollReport eventId={reservationsEvent.id} />
                  {reservationsEvent.metadata?.rsvp_enabled === true ? (
                    <EventRsvpDashboard eventId={reservationsEvent.id} />
                  ) : (
                  <AdminEventReservations
                    eventId={reservationsEvent.id}
                    eventTitle={reservationsEvent.title}
                    eventCurrency={reservationsEvent.currency}
                    eventPrice={reservationsEvent.price}
                    eventNature={reservationsEvent.metadata?.event_nature as string | undefined}
                    eventType={(reservationsEvent as any).type as string | undefined}
                    eventMetadata={reservationsEvent.metadata as Record<string, any> | undefined}
                    eventDate={reservationsEvent.date}
                    eventLocation={reservationsEvent.location}
                    eventMaxCapacity={reservationsEvent.max_capacity}
                    eventStatus={reservationsEvent.status}
                    eventPaymentMode={(reservationsEvent as any).payment_mode || "cuotas"}
                  />
                  )}
                  {reservationsEvent.metadata?.assisted_sale?.enabled === true && (
                    <TripAssistedGestionSlot key={`h-${reservationsEvent.id}`} slot="secondary" eventId={reservationsEvent.id} />
                  )}
                  {!isContactEvent(reservationsEvent.metadata) && <>
                  <div className="border-t border-border pt-6">
                    <EventRoadbookEditor eventId={reservationsEvent.id} eventTitle={reservationsEvent.title} />
                  </div>
                  <div className="border-t border-border pt-6">
                    <EventAnnouncementsManager eventId={reservationsEvent.id} />
                  </div>
                  <div className="border-t border-border pt-6">
                    <EventSurveyManager eventId={reservationsEvent.id} eventTitle={reservationsEvent.title} />
                  </div>
                  </>}
                </div>
              </TabsContent>
              <TabsContent value="presupuesto" className="pt-4">
                <EventCostSimulator eventId={reservationsEvent.id} />
              </TabsContent>
            </Tabs>
          )}

        </SheetContent>
      </Sheet>

      {/* Attendance Sheet (jornadas especiales) */}
      <Sheet open={!!attendanceEvent} onOpenChange={(open) => { if (!open) { setAttendanceEvent(null); closeLinkedPanel("asistencia"); } }}>
        <SheetContent side="bottom" className="h-[90vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="pb-2">
            <SheetTitle className="font-heading uppercase tracking-wider text-xl">Asistencia — {attendanceEvent?.title}</SheetTitle>
            <SheetDescription>Inscripciones de la jornada especial (fuente única de cupos).</SheetDescription>
          </SheetHeader>
          {attendanceJornada && (
            <PublicJornadaReport slug={attendanceJornada.slug} publicUrl={jornadaPublicUrl(attendanceJornada)} />
          )}
        </SheetContent>
      </Sheet>

      {/* Finance Sheet */}
      <Sheet open={!!financeEvent} onOpenChange={(open) => { if (!open) { setFinanceEvent(null); closeLinkedPanel("finanzas"); } }}>
        <SheetContent side="bottom" className="h-[95vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="pb-2">
            <SheetTitle className="font-heading uppercase tracking-wider text-xl">
              Finanzas — {financeEvent?.title}
            </SheetTitle>
            <SheetDescription className="sr-only">P&L y gastos del evento</SheetDescription>
          </SheetHeader>
          {financeEvent && (
            <div className="pb-8">
              {isSuperAdmin ? (
                <Tabs navigation={{ param: "financeTab", values: ["finanzas", "rentabilidad"] }} defaultValue="finanzas">
                  <TabsList>
                    <TabsTrigger value="finanzas">Finanzas</TabsTrigger>
                    <TabsTrigger value="rentabilidad">Rentabilidad</TabsTrigger>
                  </TabsList>
                  <TabsContent value="finanzas" className="pt-4">
                    <EventFinancePanel eventId={financeEvent.id} eventTitle={financeEvent.title} />
                  </TabsContent>
                  <TabsContent value="rentabilidad" className="pt-4">
                    <EventCostSimulator eventId={financeEvent.id} />
                  </TabsContent>
                </Tabs>
              ) : (
                <EventFinancePanel eventId={financeEvent.id} eventTitle={financeEvent.title} />
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Budget Sheet */}
      <Sheet
        open={!!budgetEvent}
        onOpenChange={(open) => {
          if (!open) {
            setBudgetEvent(null);
            closeLinkedPanel("presupuesto");
            fetchBudgets();
          }
        }}
      >
        <SheetContent side="bottom" className="h-[95vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="pb-2">
            <SheetTitle className="font-heading uppercase tracking-wider text-xl">
              Presupuesto — {budgetEvent?.title}
            </SheetTitle>
            <SheetDescription className="sr-only">Simulador de costos y presupuesto del evento</SheetDescription>
          </SheetHeader>
          {budgetEvent && (
            <div className="pb-8">
              <EventCostSimulator eventId={budgetEvent.id} />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <EventBudgetStartDialog
        open={budgetDialogOpen}
        onOpenChange={setBudgetDialogOpen}
        events={events.map((e) => ({ id: e.id, title: e.title, date: e.date, status: e.status }))}
        onOpenBudget={openBudget}
        onDraftCreated={() => {
          fetchEvents();
          fetchBudgets();
        }}
      />
    </div>

  );
};

export default EventsList;
