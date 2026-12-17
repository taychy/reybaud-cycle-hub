/**
 * Buscador de Inicio del alumno: lógica pura (sin red ni permisos propios).
 * Solo ordena y filtra lo que la pantalla ya está autorizada a mostrar:
 * los accesos se derivan de los permisos de StudentDashboard y los resultados
 * de las mismas consultas que usan Eventos, Tienda y el catálogo de programas.
 * Nunca incluye códigos de beneficios ni datos de otras personas.
 */

export const HOME_SEARCH_MIN_CHARS = 2;
export const HOME_SEARCH_GROUP_LIMIT = 5;
export const HOME_SEARCH_CATEGORY_LIMIT = 8;

/** Minúsculas, sin tildes ni signos, espacios colapsados. */
export function normalizeSearch(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
}

function matchesAllTokens(haystack: string, query: string): boolean {
  const tokens = normalizeSearch(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return false;
  const padded = ` ${haystack}`;
  // Cada palabra buscada debe iniciar alguna palabra del texto (prefijo), para evitar ruido.
  return tokens.every((t) => padded.includes(` ${t}`));
}

export type HomeSearchTab = "eventos" | "tienda" | "progreso";
export type HomeSearchCategory = "carreras" | "camps";

export type HomeSearchAction =
  | { type: "navigate"; to: string }
  | { type: "tab"; tab: HomeSearchTab }
  | { type: "schedules" }
  | { type: "scroll" }
  | { type: "category"; category: HomeSearchCategory };

export type HomeSearchModuleId =
  | "horarios" | "entrenamientos" | "eventos" | "carreras" | "camps" | "mundial"
  | "formacion" | "tienda" | "beneficios" | "equipamiento" | "cuenta" | "progreso";

export interface HomeSearchModule {
  id: HomeSearchModuleId;
  label: string;
  hint: string;
  keywords: string;
  action: HomeSearchAction;
}

export interface HomeSearchContext {
  /** Mismo permiso que usa la pestaña Eventos del panel del alumno. */
  canViewEvents: boolean;
  /** Mismo permiso que usa la pestaña Progreso del panel del alumno. */
  canViewProgress: boolean;
  /** true solo si el servidor confirmó el acceso a beneficios (get_my_event_benefits). Sin dato, se oculta. */
  canViewBenefits?: boolean;
  /** true solo si hay al menos un programa de formación en venta según el catálogo. */
  formationOnSale: boolean;
  /** Nombres de los programas en venta: sirven como palabras clave del acceso Formación. */
  formationNames?: string[];
}

const MODULES: HomeSearchModule[] = [
  { id: "horarios", label: "Horarios de clases", hint: "Días, sedes y profesores", keywords: "horario horarios clase clases sede sedes profesor profesores profe grilla kdt sarmiento villa nueva dias", action: { type: "schedules" } },
  { id: "entrenamientos", label: "Entrenamientos", hint: "Tu plan de la semana", keywords: "entrenamiento entrenamientos entreno entrenar plan semana rutina sesion sesiones hoy", action: { type: "scroll" } },
  { id: "eventos", label: "Eventos", hint: "Todo el calendario", keywords: "evento eventos calendario salida salidas agenda actividades", action: { type: "tab", tab: "eventos" } },
  { id: "carreras", label: "Carreras", hint: "Próximas competencias", keywords: "carrera carreras competencia competencias gran fondo granfondo correr inscripcion", action: { type: "category", category: "carreras" } },
  { id: "camps", label: "Training Camps", hint: "Viajes y camps", keywords: "training camp camps campus viaje viajes travesia concentracion", action: { type: "category", category: "camps" } },
  { id: "mundial", label: "Mundial UCI", hint: "Gran Fondo 2027", keywords: "mundial uci gran fondo world series clasificar clasificacion clasificatorias", action: { type: "navigate", to: "/mundial-uci" } },
  { id: "formacion", label: "Formación", hint: "Programas con inscripción abierta", keywords: "formacion programa programas curso cursos iniciacion inicial aprender escuela principiante principiantes", action: { type: "navigate", to: "/asesoria" } },
  { id: "tienda", label: "Tienda", hint: "Indumentaria y productos", keywords: "tienda producto productos ropa indumentaria jersey comprar compra accesorios equipamiento", action: { type: "tab", tab: "tienda" } },
  { id: "beneficios", label: "Mis beneficios y cupones", hint: "Descuentos para alumnos", keywords: "beneficio beneficios cupon cupones descuento descuentos codigo codigos promo promocion", action: { type: "navigate", to: "/alumno/beneficios" } },
  { id: "equipamiento", label: "Mi equipamiento", hint: "Qué tenés y qué te falta", keywords: "equipamiento equipo material materiales casco luces checklist lista indumentaria herramientas", action: { type: "navigate", to: "/alumno/equipamiento" } },
  { id: "cuenta", label: "Mi cuenta y pagos", hint: "Mensualidad y comprobantes", keywords: "cuenta pago pagos pagar cuota cuotas mensualidad factura facturas comprobante deuda saldo plan suscripcion", action: { type: "navigate", to: "/alumno/pagos" } },
  { id: "progreso", label: "Progreso", hint: "Tus objetivos y avances", keywords: "progreso avance avances objetivo objetivos estadisticas metricas evolucion", action: { type: "tab", tab: "progreso" } },
];

/** Accesos que este alumno puede ver. Deniega por defecto lo que dependa de un permiso. */
export function visibleModules(ctx: HomeSearchContext): HomeSearchModule[] {
  return MODULES.filter((m) => {
    if (m.id === "eventos" || m.id === "carreras" || m.id === "camps") return ctx.canViewEvents === true;
    if (m.id === "progreso") return ctx.canViewProgress === true;
    if (m.id === "formacion") return ctx.formationOnSale === true;
    if (m.id === "beneficios") return ctx.canViewBenefits === true;
    return true;
  });
}

export function matchModules(query: string, ctx: HomeSearchContext): HomeSearchModule[] {
  const extra = normalizeSearch((ctx.formationNames ?? []).join(" "));
  return visibleModules(ctx).filter((m) => {
    const text = normalizeSearch(`${m.label} ${m.keywords}`) + (m.id === "formacion" ? ` ${extra}` : "");
    return matchesAllTokens(text, query);
  });
}

export interface HomeSearchEvent {
  id: string;
  title: string;
  type: string | null;
  date: string;
  end_date: string | null;
  location: string | null;
  estado_publicacion?: string | null;
}

/** Espejo de la regla "vigente" del listado de Eventos del alumno. */
export function isUpcomingEvent(e: HomeSearchEvent, today: string): boolean {
  return e.estado_publicacion === "proximamente" || e.estado_publicacion === "agotado" || (e.end_date || e.date) >= today;
}

/** Misma agrupación por tipo que las pestañas Carreras y Viajes de Eventos. */
export const CATEGORY_TYPES: Record<HomeSearchCategory, string[]> = {
  carreras: ["carrera"],
  camps: ["camp", "viaje"],
};

const TYPE_WORDS: Record<string, string> = {
  carrera: "carrera carreras competencia gran fondo",
  camp: "camp camps training camp viaje viajes",
  viaje: "viaje viajes camp camps",
  record_hora: "record hora",
};

export function eventTypeLabel(type: string | null): string {
  if (type === "carrera") return "Carrera";
  if (type === "camp") return "Training Camp";
  if (type === "viaje") return "Viaje";
  if (type === "record_hora") return "Record";
  return "Evento";
}

export function searchEvents(
  events: HomeSearchEvent[],
  query: string,
  opts: { today: string; category?: HomeSearchCategory | null; limit?: number },
): HomeSearchEvent[] {
  const q = normalizeSearch(query);
  const types = opts.category ? CATEGORY_TYPES[opts.category] : null;
  return events
    .filter((e) => isUpcomingEvent(e, opts.today))
    .filter((e) => !types || types.includes(e.type ?? ""))
    .filter((e) => {
      if (!q) return !!types; // sin texto solo se listan eventos dentro de una categoría elegida
      const text = normalizeSearch(`${e.title} ${e.location ?? ""} ${TYPE_WORDS[e.type ?? ""] ?? ""}`);
      return matchesAllTokens(text, q);
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, opts.limit ?? HOME_SEARCH_GROUP_LIMIT);
}

export interface HomeSearchProduct {
  id: string;
  name: string;
  marca: string | null;
}

export function searchProducts(products: HomeSearchProduct[], query: string, limit = HOME_SEARCH_GROUP_LIMIT): HomeSearchProduct[] {
  if (!normalizeSearch(query)) return [];
  return products
    .filter((p) => matchesAllTokens(normalizeSearch(`${p.name} ${p.marca ?? ""}`), query))
    .slice(0, limit);
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Fecha literal (sin Date) para evitar corrimientos de zona horaria. */
export function formatEventDate(date: string | null | undefined): string {
  const [y, m, d] = (date ?? "").slice(0, 10).split("-");
  const month = MONTHS[Number(m) - 1];
  if (!y || !month || !d) return "";
  return `${Number(d)} ${month} ${y}`;
}
