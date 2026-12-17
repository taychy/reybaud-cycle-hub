import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Calendar, ChevronRight, CreditCard, Dumbbell, Flag, GraduationCap, MapPin, Mountain, Search, ShoppingBag,
  Ticket, TrendingUp, Trophy, X, type LucideIcon,
 Backpack } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { isCatalogSellable, isFormationProgram } from "@/lib/programCatalogVisibility";
import { isInternalCatalogPlan } from "@/lib/scheduledTariff";
import {
  HOME_SEARCH_CATEGORY_LIMIT, HOME_SEARCH_MIN_CHARS, eventTypeLabel, formatEventDate, matchModules, normalizeSearch,
  searchEvents, searchProducts, visibleModules,
  type HomeSearchAction, type HomeSearchCategory, type HomeSearchEvent, type HomeSearchModuleId,
  type HomeSearchProduct, type HomeSearchTab,
} from "@/lib/homeSearch";

interface HomeSearchProps {
  /** Permisos ya calculados por el panel del alumno (no se recalculan ni amplían acá). */
  canViewEvents: boolean;
  canViewProgress: boolean;
  /** Acceso a beneficios confirmado por el servidor; por defecto oculto. */
  canViewBenefits?: boolean;
  onOpenSchedules: () => void;
  /** Cambia de pestaña con las mismas restricciones del panel. */
  onGoToTab: (tab: HomeSearchTab) => void;
  /** Lleva al bloque de entrenamientos que ya está en pantalla. */
  onGoToTraining: () => void;
}

interface Option {
  key: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  action: HomeSearchAction;
}
interface Group { key: string; label: string; options: Option[] }

const MODULE_ICONS: Record<HomeSearchModuleId, LucideIcon> = {
  horarios: Calendar, entrenamientos: Dumbbell, eventos: MapPin, carreras: Flag, camps: Mountain, mundial: Trophy,
  formacion: GraduationCap, tienda: ShoppingBag, beneficios: Ticket, equipamiento: Backpack, cuenta: CreditCard, progreso: TrendingUp,
};
const CATEGORY_LABEL: Record<HomeSearchCategory, string> = { carreras: "Carreras", camps: "Training Camps" };
// Sin caché entre aperturas: cada vez que se abre el buscador se vuelve a consultar,
// para no mostrar contenido despublicado ni resultados de otra sesión.
const FRESH = { staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, retry: 1 } as const;
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const HomeSearch = ({ canViewEvents, canViewProgress, canViewBenefits = false, onOpenSchedules, onGoToTab, onGoToTraining }: HomeSearchProps) => {
  const navigate = useNavigate();
  const baseId = useId();
  const listId = `${baseId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<HomeSearchCategory | null>(null);
  const [active, setActive] = useState(0);
  // El filtrado es en memoria: se usa el texto actual para que Enter nunca elija un resultado anterior.
  const deferredQuery = query;
  const hasQuery = normalizeSearch(deferredQuery).length >= HOME_SEARCH_MIN_CHARS;

  // Identidad efectiva (sesión + ficha vista en modo "ver como"): aísla el caché por perfil.
  const { isImpersonating, targetAlumno } = useImpersonation();
  const [userId, setUserId] = useState<string | null>(null);
  const knownUser = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive || knownUser.current !== undefined) return;
      knownUser.current = data.session?.user?.id ?? null;
      setUserId(knownUser.current);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user?.id ?? null;
      // Solo ante un cambio real de usuario (no en renovaciones de sesión): cerrar y limpiar.
      if (knownUser.current !== undefined && knownUser.current !== next) { setOpen(false); setQuery(""); }
      knownUser.current = next;
      setUserId(next);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);
  const identity = userId ? `${userId}:${isImpersonating ? targetAlumno?.id ?? "?" : "self"}` : null;
  const scope = [identity, canViewEvents, canViewProgress] as const;

  // Las consultas se disparan recién al abrir el buscador y se filtran en memoria.
  // Mismos filtros que el listado de Eventos del alumno; solo si el panel permite ver eventos.
  const eventsQuery = useQuery({
    queryKey: ["home-search", "events", ...scope],
    enabled: open && !!identity && canViewEvents,
    ...FRESH,
    queryFn: async (): Promise<HomeSearchEvent[]> => {
      const { data, error } = await supabase
        .from("events")
        .select("id, title, type, date, end_date, location, estado_publicacion")
        .eq("is_active", true)
        .eq("visible_to_students", true)
        .in("estado_publicacion", ["proximamente", "publicado", "agotado", "cerrado"])
        .order("date", { ascending: true })
        .limit(300);
      if (error) throw error;
      return (data as unknown as HomeSearchEvent[]) ?? [];
    },
  });

  // Mismo filtro que la Tienda del alumno (productos activos).
  const productsQuery = useQuery({
    queryKey: ["home-search", "products", ...scope],
    enabled: open && !!identity,
    ...FRESH,
    queryFn: async (): Promise<HomeSearchProduct[]> => {
      const { data, error } = await supabase
        .from("store_products")
        .select("id, name, marca")
        .eq("status", "active")
        .order("featured_order", { ascending: true, nullsFirst: false })
        .limit(300);
      if (error) throw error;
      return (data as unknown as HomeSearchProduct[]) ?? [];
    },
  });

  // Misma regla de oferta que el catálogo: solo programas de formación con inscripción vigente.
  const formationQuery = useQuery({
    queryKey: ["home-search", "formation", ...scope],
    enabled: open && !!identity,
    ...FRESH,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from("planes")
        .select("nombre, categoria, tipo, activo, visibilidad, es_programa_cerrado, landing_public, fecha_inicio_inscripcion, fecha_fin_inscripcion, fecha_cierre_inscripcion")
        .eq("activo", true)
        .eq("visibilidad", "visible");
      if (error) throw error;
      return ((data as any[]) ?? [])
        .filter((p) => !isInternalCatalogPlan(p) && isFormationProgram(p) && isCatalogSellable(p))
        .map((p) => p.nombre as string);
    },
  });

  // Solo se usan datos de la consulta vigente de este perfil; mientras se refresca no se muestran los anteriores.
  const eventsData = eventsQuery.isSuccess && !eventsQuery.isFetching ? eventsQuery.data : undefined;
  const productsData = productsQuery.isSuccess && !productsQuery.isFetching ? productsQuery.data : undefined;
  const formationData = formationQuery.isSuccess && !formationQuery.isFetching ? formationQuery.data : undefined;

  const ctx = useMemo(() => ({
    canViewEvents,
    canViewProgress,
    canViewBenefits,
    formationOnSale: (formationData?.length ?? 0) > 0,
    formationNames: formationData ?? [],
  }), [canViewEvents, canViewProgress, canViewBenefits, formationData]);

  const groups = useMemo<Group[]>(() => {
    const out: Group[] = [];
    const eventOption = (e: HomeSearchEvent): Option => ({
      key: `event-${e.id}`,
      label: e.title,
      hint: [eventTypeLabel(e.type), formatEventDate(e.date), e.location].filter(Boolean).join(" · "),
      icon: e.type === "carrera" ? Flag : e.type === "camp" || e.type === "viaje" ? Mountain : MapPin,
      action: { type: "navigate", to: `/eventos/${e.id}` },
    });
    const events = canViewEvents ? eventsData ?? [] : [];

    if (category) {
      const found = searchEvents(events, hasQuery ? deferredQuery : "", { today: todayISO(), category, limit: HOME_SEARCH_CATEGORY_LIMIT });
      if (found.length) out.push({ key: "events", label: CATEGORY_LABEL[category], options: found.map(eventOption) });
      return out;
    }

    const modules = hasQuery ? matchModules(deferredQuery, ctx) : visibleModules(ctx);
    if (modules.length) {
      out.push({
        key: "modules",
        label: hasQuery ? "Accesos" : "Sugerencias",
        options: modules.map((m) => ({ key: `module-${m.id}`, label: m.label, hint: m.hint, icon: MODULE_ICONS[m.id], action: m.action })),
      });
    }
    if (hasQuery) {
      const found = searchEvents(events, deferredQuery, { today: todayISO() });
      if (found.length) out.push({ key: "events", label: "Eventos", options: found.map(eventOption) });
      const products = searchProducts(productsData ?? [], deferredQuery);
      if (products.length) {
        out.push({
          key: "products",
          label: "Tienda",
          options: products.map((p) => ({
            key: `product-${p.id}`, label: p.name, hint: p.marca || "Producto", icon: ShoppingBag,
            action: { type: "navigate", to: `/tienda/producto/${p.id}` },
          })),
        });
      }
    }
    return out;
  }, [category, hasQuery, deferredQuery, ctx, canViewEvents, eventsData, productsData]);

  const options = useMemo(() => groups.flatMap((g) => g.options), [groups]);
  useEffect(() => { setActive(0); }, [deferredQuery, category, options.length]);

  const needsData = hasQuery || !!category;
  const loading = needsData && (!identity || (canViewEvents && eventsQuery.isFetching) || (!category && productsQuery.isFetching));
  const failed = needsData && !loading && ((canViewEvents && eventsQuery.isError) || (!category && productsQuery.isError));

  const close = () => { setOpen(false); setCategory(null); };
  const reset = () => { setQuery(""); close(); };

  // Cerrar al tocar fuera.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const select = (opt: Option) => {
    const a = opt.action;
    if (a.type === "category") {
      setCategory(a.category);
      setQuery("");
      inputRef.current?.focus();
      return;
    }
    reset();
    inputRef.current?.blur();
    if (a.type === "navigate") navigate(a.to, { state: { from: "/alumno" } });
    else if (a.type === "tab") onGoToTab(a.tab);
    else if (a.type === "schedules") onOpenSchedules();
    else onGoToTraining();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (open) { e.preventDefault(); if (category) setCategory(null); else close(); }
      else if (query) setQuery("");
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (!options.length) return;
      setActive((i) => (e.key === "ArrowDown" ? (i + 1) % options.length : (i - 1 + options.length) % options.length));
    } else if (e.key === "Home" && open && options.length) { e.preventDefault(); setActive(0); }
    else if (e.key === "End" && open && options.length) { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === "Enter" && open && options[active]) { e.preventDefault(); select(options[active]); }
    else if (e.key === "Backspace" && !query && category) setCategory(null);
  };

  const optionId = (i: number) => `${baseId}-opt-${i}`;
  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open]);

  const empty = !loading && !failed && options.length === 0;
  const term = deferredQuery.trim();
  let index = -1;

  return (
    <div
      ref={rootRef}
      role="search"
      aria-label="Buscar en la app"
      className="relative w-full"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close(); }}
    >
      <div className="flex h-12 w-full items-center gap-2 rounded-full border border-search-border bg-search px-4 text-search-foreground shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-background">
        <Search className="h-5 w-5 shrink-0 text-search-muted" aria-hidden="true" />
        {category && (
          <button
            type="button"
            onClick={() => { setCategory(null); inputRef.current?.focus(); }}
            className="flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-search-foreground"
            aria-label={`Quitar filtro ${CATEGORY_LABEL[category]}`}
          >
            {CATEGORY_LABEL[category]} <X className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? optionId(active) : undefined}
          aria-label="¿Qué estás buscando?"
          placeholder={category ? "Filtrar por nombre" : "¿Qué estás buscando?"}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={60}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-search-foreground placeholder:text-search-muted focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(""); inputRef.current?.focus(); }}
            className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-search-muted hover:text-search-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Limpiar búsqueda"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-[60vh] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-xl shadow-black/40">
          <div id={listId} role="listbox" aria-label="Resultados de búsqueda">
            {groups.map((g) => (
              <div key={g.key} role="group" aria-labelledby={`${baseId}-g-${g.key}`} className="mb-1 last:mb-0">
                <p id={`${baseId}-g-${g.key}`} className="px-3 pb-1 pt-2 text-[11px] font-heading font-semibold uppercase tracking-wider text-muted-foreground">
                  {g.label}
                </p>
                {g.options.map((opt) => {
                  index += 1;
                  const i = index;
                  const Icon = opt.icon;
                  return (
                    <div
                      key={opt.key}
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === active}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => setActive(i)}
                      onClick={() => select(opt)}
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${i === active ? "bg-muted ring-1 ring-primary/70" : ""}`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-medium">{opt.label}</span>
                        {opt.hint && <span className="block break-words text-xs text-muted-foreground">{opt.hint}</span>}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div role="status" aria-live="polite" className="text-sm">
            {loading && <p className="px-3 py-3 text-muted-foreground">Buscando…</p>}
            {failed && (
              <p className="px-3 py-3 text-destructive">
                No pudimos completar la búsqueda. Revisá tu conexión y probá de nuevo.
              </p>
            )}
            {empty && (
              <p className="px-3 py-3 text-muted-foreground">
                {category
                  ? `No hay ${CATEGORY_LABEL[category].toLowerCase()} próximos${term ? ` para «${term}»` : ""}.`
                  : `No encontramos resultados para «${term}». Probá con otra palabra.`}
              </p>
            )}
            {!loading && !failed && options.length > 0 && hasQuery && (
              <span className="sr-only">{options.length} resultados</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default HomeSearch;
