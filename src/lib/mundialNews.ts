/** Hub editorial público «Mundial UCI Gran Fondo 2027». Lógica pura y contenido base. */
export const MUNDIAL_CATEGORIES = ["mundial_2027", "clasificacion", "resultados", "reybaud"] as const;
export type MundialCategory = (typeof MUNDIAL_CATEGORIES)[number];
export type MundialFilter = "todas" | MundialCategory;

export const MUNDIAL_CATEGORY_LABEL: Record<MundialCategory, string> = {
  mundial_2027: "Mundial 2027",
  clasificacion: "Clasificación",
  resultados: "Resultados",
  reybaud: "Reybaud",
};

export interface MundialNewsItem {
  id: string;
  title: string;
  summary: string;
  body?: string | null;
  category: MundialCategory;
  published_on: string; // YYYY-MM-DD
  source_name?: string | null;
  source_url?: string | null;
  image_url?: string | null;
  image_credit?: string | null;
  featured?: boolean;
  status?: "borrador" | "publicada";
  deleted_at?: string | null;
}

export const UCI_SOURCES = {
  courses: "https://ucigranfondoworldseries.com/en/haute-savoie-mont-blanc-2027-reveals-gran-fondo-world-championship-courses/",
  uciRegulations: "https://www.uci.org/regulations/3MyLDDrwJCJJ0BGGOFzOat",
  gfwsRegulations: "https://ucigranfondoworldseries.com/en/regulations/",
  calendar: "https://ucigranfondoworldseries.com/en/calendar/",
  qualified: "https://ucigranfondoworldseries.com/en/qualified-riders/",
};

export const MUNDIAL_COURSES = [
  { name: "Contrarreloj", date: "22 de agosto", km: "12,7 km", gain: "+432 m", note: null },
  { name: "Gran Fondo", date: "24 de agosto", km: "115 km", gain: "+3.256 m", note: null },
  { name: "Medio Fondo", date: "24 de agosto", km: "80 km", gain: "+2.150 m", note: "Categorías de mayor edad" },
];

export const MUNDIAL_SEED_NEWS: MundialNewsItem[] = [
  {
    id: "seed-colombia-2026", category: "resultados", published_on: "2026-11-30", featured: true,
    title: "Gran Fondo Colombia en Medellín: Montoya y Beltrán ganan",
    summary: "La fecha colombiana de la UCI Gran Fondo World Series cerró con victorias de Montoya y Beltrán. Los resultados de carrera no equivalen a la clasificación oficial: esa la confirma la UCI.",
    source_name: "UCI Gran Fondo World Series",
    source_url: "https://ucigranfondoworldseries.com/en/montoya-and-beltran-take-victory-at-uci-gran-fondo-colombia-in-medellin/",
  },
  {
    id: "seed-clasificacion-2027", category: "clasificacion", published_on: "2026-11-26",
    title: "La UCI actualizó el documento de clasificación 2027",
    summary: "El documento oficial que regula la clasificación al Mundial 2027 forma parte del Reglamento UCI, Parte XV. Ante cualquier duda, manda siempre el texto oficial.",
    source_name: "Reglamento UCI", source_url: UCI_SOURCES.uciRegulations,
  },
  {
    id: "seed-siete-lagos-2026", category: "resultados", published_on: "2026-11-23",
    title: "Siete Lagos: primera fecha de la World Series en Argentina",
    summary: "Duque y Bocchino se impusieron al sprint en un Gran Fondo Siete Lagos histórico en la Patagonia, la primera fecha del circuito disputada en el país.",
    source_name: "UCI Gran Fondo World Series",
    source_url: "https://ucigranfondoworldseries.com/en/duque-and-bocchino-sprint-to-victory-at-historic-gran-fondo-siete-lagos-in-patagonia/",
  },
  {
    id: "seed-registro-2027", category: "reybaud", published_on: "2026-12-01",
    title: "Estado al 1/12/2026: invitaciones e inscripción",
    summary: "A esta fecha, las invitaciones oficiales no se emiten antes del nuevo año, la inscripción requiere licencia 2027 y la plataforma todavía no está abierta. Puede cambiar: revisá la fuente oficial.",
    source_name: "UCI Gran Fondo World Series", source_url: UCI_SOURCES.gfwsRegulations,
  },
  {
    id: "seed-circuitos-2027", category: "mundial_2027", published_on: "2026-10-01",
    title: "Se presentaron los circuitos del Mundial 2027",
    summary: "Haute-Savoie Mont-Blanc mostró los recorridos: contrarreloj de 12,7 km el 22 de agosto y Gran Fondo de 115 km o Medio Fondo de 80 km el 24 de agosto.",
    source_name: "UCI Gran Fondo World Series", source_url: UCI_SOURCES.courses,
  },
];

export function isMundialFilter(v: string | null): v is MundialFilter {
  return v === "todas" || (MUNDIAL_CATEGORIES as readonly string[]).includes(v ?? "");
}

/** Solo publicadas y no borradas; más reciente primero. */
export function publicMundialNews(items: MundialNewsItem[], filter: MundialFilter = "todas") {
  return items
    .filter((n) => !n.deleted_at && (n.status ?? "publicada") === "publicada")
    .filter((n) => filter === "todas" || n.category === filter)
    .sort((a, b) => b.published_on.localeCompare(a.published_on));
}

export function pickFeatured(items: MundialNewsItem[]) {
  return items.find((n) => n.featured) ?? items[0] ?? null;
}

/** Fecha literal sin desfase horario. */
export function formatNewsDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function isSafeHttpUrl(url: string | null | undefined) {
  if (!url) return false;
  try { const u = new URL(url); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}
