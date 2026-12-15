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