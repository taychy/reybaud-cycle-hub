import { z } from "zod";

export const SCOTT_JORNADA_SLUG = "scott-28-noviembre";
export const SCOTT_JORNADA_URL = "https://reybaud-app.com/scott-28-noviembre";
export const SCOTT_DEC_JORNADA_SLUG = "scott-19-diciembre";
export const SCOTT_DEC_JORNADA_URL = "https://reybaud-app.com/scott-19-diciembre";
export const ARRIVAL_OPTIONS = [
  { value: "bici", short: "Pedaleando", label: "Voy pedaleando desde Parque Sarmiento", detail: "Salida 9:00 desde Parque Sarmiento. Regreso en bici de 12:00 a 13:00 al Parque." },
  { value: "auto", short: "En auto", label: "Voy en auto directo a Scott San Isidro", detail: "Encuentro en Scott San Isidro a las 10:15. Fin 12:00, sin rodada." },
] as const;
export type ArrivalMode = (typeof ARRIVAL_OPTIONS)[number]["value"];
export const arrivalOption = (mode: unknown) => ARRIVAL_OPTIONS.find(o => o.value === mode);
/** Arrival mode is mandatory only to confirm a seat in a jornada that asks for it; "No voy" never needs it. */
export const arrivalMissing = (requiresArrival: boolean | undefined, response: string, mode: unknown) =>
  !!requiresArrival && response === "voy" && !arrivalOption(mode);
/** Seats are shared: counts by mode only describe confirmed people, never separate quotas. */
export function arrivalCounts(attendees: { response?: string; arrival_mode?: string | null }[]) {
  const going = attendees.filter(a => a.response === "voy");
  return { bici: going.filter(a => a.arrival_mode === "bici").length, auto: going.filter(a => a.arrival_mode === "auto").length, total: going.length };
}
export const NO_DEVICE = "No tengo";
export const DEVICE_BRANDS = ["Garmin", "Wahoo", "Bryton", "iGPSPORT", "Magene", "Otro", NO_DEVICE] as const;
const DEVICE_SEP = " · ";
/** Device is stored as one text: "Marca", "Marca · modelo" or "No tengo" (which never carries a model). */
export function composeDevice(brand: string, model = "") {
  if (!(DEVICE_BRANDS as readonly string[]).includes(brand)) return "";
  return brand === NO_DEVICE || !model.trim() ? brand : `${brand}${DEVICE_SEP}${model}`;
}
export function parseDevice(device: string | null | undefined) {
  const text = device ?? "";
  const [brand, ...rest] = text.split(DEVICE_SEP);
  if ((DEVICE_BRANDS as readonly string[]).includes(brand)) return { brand, model: rest.join(DEVICE_SEP) };
  return { brand: text.trim() ? "Otro" : "", model: text };
}
export const NO_SENSOR = "Ninguno";
export const SENSOR_OPTIONS = ["Frecuencia cardíaca", "Cadencia", "Velocidad", "Potencia", NO_SENSOR] as const;
export const parseSensors = (sensors: string | null | undefined) =>
  SENSOR_OPTIONS.filter(o => (sensors ?? "").split(",").map(x => x.trim()).includes(o)) as string[];
/** Multi-selection where "Ninguno" excludes the rest and vice versa. */
export function toggleSensor(sensors: string | null | undefined, sensor: string) {
  const current = parseSensors(sensors);
  const next = current.includes(sensor) ? current.filter(x => x !== sensor)
    : sensor === NO_SENSOR ? [NO_SENSOR] : [...current.filter(x => x !== NO_SENSOR), sensor];
  return SENSOR_OPTIONS.filter(o => next.includes(o)).join(", ");
}
export type JornadaReportRow = { first_name?: string; last_name?: string; phone?: string; response?: string; alumno_id?: string | null; arrival_mode?: string | null; device?: string | null; sensors?: string | null; setup_goal?: string | null };
/** "todas" keeps every answer; a mode keeps only confirmed people arriving that way. */
export const filterByArrival = <T extends { response?: string; arrival_mode?: string | null }>(rows: T[], mode: string) =>
  mode === "bici" || mode === "auto" ? rows.filter(r => r.response === "voy" && r.arrival_mode === mode) : rows;
export function jornadaCsv(rows: JornadaReportRow[]) {
  // Leading apostrophe stops spreadsheets from running a typed text as a formula.
  const cell = (v: unknown) => { const t = String(v ?? ""); return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const lines = rows.map(a => [a.first_name, a.last_name, a.phone, a.response === "voy" ? "Confirmado" : "No voy / cancelado", a.alumno_id ? "Alumno" : "Público",
    arrivalOption(a.arrival_mode)?.short ?? "", a.device, a.sensors, a.setup_goal].map(cell).join(";"));
  return "\uFEFF" + ['"Nombre";"Apellido";"WhatsApp";"Estado";"Origen";"Cómo llega";"Dispositivo";"Sensores";"Quiere configurar"', ...lines].join("\r\n");
}
export function normalizeJornadaPhone(raw: string): string {
  if (raw.length > 40 || !/^\+?[0-9 ().-]+$/.test(raw)) return "";
  let phone = raw.replace(/\D/g, "").replace(/^00/, "");
  if (phone.length === 10) phone = `549${phone}`;
  if (phone.length === 12 && phone.startsWith("54")) phone = `549${phone.slice(2)}`;
  return phone;
}
export const jornadaFormSchema = z.object({
  first_name: z.string().trim().min(1, "Completá tu nombre").max(100),
  last_name: z.string().trim().min(1, "Completá tu apellido").max(100),
  phone: z.string().transform(normalizeJornadaPhone).pipe(z.string().regex(/^[1-9][0-9]{7,14}$/, "Ingresá un WhatsApp válido con código de país")),
  response: z.enum(["voy", "no_voy"]),
  arrival_mode: z.enum(["bici", "auto"]).nullish(),
  device: z.string().trim().max(120, "Dispositivo: máximo 120 caracteres").nullish(),
  sensors: z.string().trim().max(200, "Sensores: máximo 200 caracteres").nullish(),
  setup_goal: z.string().trim().max(500, "Máximo 500 caracteres").nullish(),
});
export type JornadaOwn = z.infer<typeof jornadaFormSchema>;
export type JornadaStatus = { title: string; date: string; capacity: number; confirmed: number; is_open: boolean; requires_arrival?: boolean; own: JornadaOwn | null };
export function createJornadaToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
}
export function jornadaError(message: string) {
  for (const known of ["Cupos completos", "Inscripción cerrada", "Ese WhatsApp ya está registrado.", "Enlace de otra persona", "WhatsApp inválido", "Elegí cómo llegás"]) {
    if (message.includes(known)) return known === "Ese WhatsApp ya está registrado." ? "Ese WhatsApp ya está registrado. Reabrí tu enlace personal o consultá a la organización." : known;
  }
  return "No pudimos guardar tu respuesta. Revisá los datos e intentá de nuevo.";
}