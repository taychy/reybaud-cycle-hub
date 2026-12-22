// Encuesta pública de ingreso (/ingreso): lógica pura. Las respuestas viven solo en memoria del navegador.
import type { ClassDay, SedeSchedule } from "@/lib/classSchedules";
import { closureNotices, hasOpenDate, type PublicSchedule } from "@/lib/publicClassSchedule";
import { todayAR } from "@/lib/scheduledTariff";

export const INGRESO_WHATSAPP = "5491140312299";
export const INGRESO_UTM = "utm_source=encuesta&utm_medium=ingreso";

export type Experiencia = "no_se_andar" | "empiezo" | "solo" | "grupo" | "compito";
export type Bici = "ruta" | "gravel" | "mtb" | "urbana" | "ninguna";
export type Objetivo = "tecnica" | "grupo" | "plan" | "camp" | "conocer" | "fondos";
export type SedeKey = "kdt" | "parque" | "villa_nueva";
export type SedeChoice = SedeKey | "distancia" | "cualquiera";
export type Franja = "semana_manana" | "semana_tarde" | "sabado" | "domingo";
export type Disponibilidad = Franja | "variable";

export interface Answers { experiencia?: Experiencia; bici?: Bici; objetivo?: Objetivo; sede?: SedeChoice; disponibilidad: Disponibilidad[] }
export const EMPTY_ANSWERS: Answers = { disponibilidad: [] };

interface Opt { value: string; label: string; frase: string }
export interface Step { key: keyof Answers; title: string; hint?: string; multi?: boolean; options: Opt[] }

export const INGRESO_STEPS: Step[] = [
  { key: "experiencia", title: "Cuánta experiencia tenés arriba de la bici?", options: [
    { value: "no_se_andar", label: "Todavía no sé andar", frase: "todavía no sé andar en bici" },
    { value: "empiezo", label: "Ya pedaleo y estoy empezando", frase: "ya pedaleo y estoy empezando" },
    { value: "solo", label: "Salgo a rodar por mi cuenta", frase: "salgo a rodar por mi cuenta" },
    { value: "grupo", label: "Ruedo en grupo", frase: "ya ruedo en grupo" },
    { value: "compito", label: "Compito", frase: "compito" },
  ] },
  { key: "bici", title: "Qué bici tenés?", options: [
    { value: "ruta", label: "Ruta", frase: "tengo bici de ruta" },
    { value: "gravel", label: "Gravel", frase: "tengo bici de gravel" },
    { value: "mtb", label: "MTB", frase: "tengo una MTB" },
    { value: "urbana", label: "Urbana u otra", frase: "tengo una bici urbana u otra" },
    { value: "ninguna", label: "Todavía no tengo", frase: "todavía no tengo bici" },
  ] },
  { key: "objetivo", title: "Qué estás buscando?", options: [
    { value: "tecnica", label: "Técnica y confianza", frase: "busco mejorar técnica y confianza" },
    { value: "grupo", label: "Entrenar en grupo", frase: "busco entrenar en grupo" },
    { value: "plan", label: "Un plan personal", frase: "busco un plan personal" },
    { value: "camp", label: "Un camp o viaje", frase: "me interesa un camp o viaje" },
    { value: "fondos", label: "Salidas de fondo", frase: "me interesan las salidas de fondo" },
    { value: "conocer", label: "Conocer la escuela", frase: "quiero conocer la escuela" },
  ] },
  { key: "sede", title: "Dónde te queda mejor?", options: [
    { value: "kdt", label: "KDT · Palermo", frase: "me queda mejor KDT, en Palermo" },
    { value: "parque", label: "Parque Sarmiento · Saavedra", frase: "me queda mejor Parque Sarmiento, en Saavedra" },
    { value: "villa_nueva", label: "Villa Nueva · Zona Norte", frase: "me queda mejor Villa Nueva, en Zona Norte" },
    { value: "distancia", label: "A distancia", frase: "prefiero entrenar a distancia" },
    { value: "cualquiera", label: "Cualquiera", frase: "puedo ir a cualquier sede" },
  ] },
  { key: "disponibilidad", title: "Cuándo podés entrenar?", hint: "Podés marcar más de una.", multi: true, options: [
    { value: "semana_manana", label: "Días de semana a la mañana", frase: "los días de semana a la mañana" },
    { value: "semana_tarde", label: "Días de semana a la tarde", frase: "los días de semana a la tarde" },
    { value: "sabado", label: "Sábado", frase: "los sábados" },
    { value: "domingo", label: "Domingo", frase: "los domingos" },
    { value: "variable", label: "Mis horarios varían", frase: "con horarios variables" },
  ] },
];

export const isStepAnswered = (step: Step, a: Answers) =>
  step.multi ? (a[step.key] as string[]).length > 0 : a[step.key] != null;

const SEDE_PATTERN: Record<SedeKey, RegExp> = { kdt: /kdt/i, parque: /sarmiento/i, villa_nueva: /villa\s*nueva/i };
export const SEDE_LABEL: Record<SedeKey, string> = { kdt: "KDT", parque: "Parque Sarmiento", villa_nueva: "Villa Nueva" };
export function sedeKeyOf(name: string | null | undefined): SedeKey | null {
  return (Object.keys(SEDE_PATTERN) as SedeKey[]).find((k) => SEDE_PATTERN[k].test(name ?? "")) ?? null;
}

const DAY_INDEX: Record<ClassDay, number> = { Domingo: 0, Lunes: 1, Martes: 2, Miércoles: 3, Jueves: 4, Viernes: 5, Sábado: 6 };
const DAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/** Franja de una clase o bloque (0 = domingo). La tarde empieza a las 13:00. */
export function franjaOf(diaSemana: number, horaInicio: string): Franja {
  if (diaSemana === 6) return "sabado";
  if (diaSemana === 0) return "domingo";
  return horaInicio.slice(0, 5) < "13:00" ? "semana_manana" : "semana_tarde";
}
const franjas = (a: Answers) => a.disponibilidad.filter((d): d is Franja => d !== "variable");

export interface IngresoService { id: string; slug: string; nombre: string; precio: number | null; moneda: string }
export interface IngresoBlock { slug: string; sede: SedeKey; dia_semana: number; hora_inicio: string; hora_fin?: string | null }
export interface IngresoPlan { id: string; nombre: string; precio: number; moneda: string; clases_por_semana?: number | null; frecuencia?: string | null; tipo?: string | null; categoria?: string | null; tipo_consumo?: string | null; es_programa_cerrado?: boolean | null }
export interface IngresoCtx { schedule: PublicSchedule; services: IngresoService[]; blocks: IngresoBlock[]; plans: IngresoPlan[];
  /** Fecha de Buenos Aires (YYYY-MM-DD) desde la que se miran los próximos 14 días. Por defecto, hoy. */
  today?: string }

export interface SlotLine { sede: SedeKey; text: string }
export interface Fee { label: string; precio: number; moneda: string }
export interface Booking { servicio: string; precio: number | null; moneda: string; horarios: string[]; bookUrl: string }
export interface Recommendation {
  kind: "equipo" | "grupo" | "tecnica" | "fondos" | "camp" | "asesoria" | "conocer";
  titulo: string;
  /** Motivo concreto, se muestra primero. */
  motivo: string;
  slots?: SlotLine[];
  scheduleSource?: PublicSchedule["source"];
  /** Cierres fechados vigentes en los próximos 14 días. */
  avisos?: string[];
  fees?: Fee[];
  booking?: Booking;
  link?: { label: string; to: string };
  /** Pregunta útil para cerrar el mensaje de WhatsApp. */
  pregunta: string;
}

export const bookingUrl = (slug: string) => `/reservar/${slug}?${INGRESO_UTM}`;

/** Canal de Instagram por el que llegó la persona. Solo se reconoce utm_source=instagram con utm_medium bio, story o dm. */
export type IgChannel = "ig_bio" | "ig_story" | "ig_dm";
const IG_MEDIUM: Record<string, IgChannel> = { bio: "ig_bio", story: "ig_story", dm: "ig_dm" };
const IG_MEDIUM_OF = Object.fromEntries(Object.entries(IG_MEDIUM).map(([m, c]) => [c, m])) as Record<IgChannel, string>;
const single = (p: URLSearchParams, key: string) => { const all = p.getAll(key); return all.length === 1 ? all[0].trim().toLowerCase() : null; };
/** Un parámetro repetido, otro origen u otro medio no se reconocen: ante duda, sin canal. */
export function instagramChannel(search: string | null | undefined): IgChannel | null {
  const p = new URLSearchParams(String(search ?? "").split("#")[0].replace(/^[^?]*\?/, ""));
  if (single(p, "utm_source") !== "instagram") return null;
  const medium = single(p, "utm_medium");
  return medium && Object.prototype.hasOwnProperty.call(IG_MEDIUM, medium) ? IG_MEDIUM[medium] : null;
}
/** Query canónica para llevar el canal entre /conecta e /ingreso: nunca copia otros parámetros. Sin canal, cadena vacía. */
export const instagramQuery = (ch: IgChannel | null) => (ch ? `?utm_source=instagram&utm_medium=${IG_MEDIUM_OF[ch]}` : "");
const EVALUATORIA_URL = bookingUrl("clase-evaluatoria");
/** Solo el enlace de evaluatoria de la encuesta suma utm_content; cualquier otra URL, o sin canal, queda exactamente igual. */
export const withInstagramChannel = (url: string, ch: IgChannel | null) =>
  ch && url === EVALUATORIA_URL ? `${url}&utm_content=${ch}` : url;

const FRECUENCIAS = [["1x_semana", "1 vez por semana"], ["2x_semana", "2 veces por semana"], ["mensual_libre", "Pase libre"]] as const;
/**
 * Cuotas mensuales grupales: solo categoría grupal con frecuencia exacta 1x / 2x / libre.
 * Quedan fuera pista, distancia, bonos, programas cerrados y planes de prueba. Si una frecuencia
 * tiene más de un plan candidato no se muestra: se consulta, nunca se elige el más barato.
 */
export function groupFees(plans: IngresoPlan[]): Fee[] {
  const grupales = plans.filter((p) =>
    p.categoria === "grupal" && p.tipo_consumo !== "bono" && !p.es_programa_cerrado &&
    !/pista|distancia|\btest\b|prueba/i.test(`${p.nombre} ${p.tipo ?? ""}`));
  return FRECUENCIAS.flatMap(([frecuencia, label]) => {
    const found = grupales.filter((p) => p.frecuencia === frecuencia);
    return found.length === 1 ? [{ label, precio: found[0].precio, moneda: found[0].moneda }] : [];
  });
}

const levelOk = (a: Answers, pelotones: string[]) =>
  a.experiencia === "empiezo"
    ? pelotones.some((g) => /^(g4|inicial|principiante)$/i.test(g))
    : pelotones.some((g) => /^g[123]$/i.test(g));

/** Clases regulares compatibles con nivel, sede y disponibilidad elegidos. */
export function matchingSlots(a: Answers, sedes: SedeSchedule[]): SlotLine[] {
  const wanted = franjas(a);
  const out: SlotLine[] = [];
  for (const s of sedes) {
    const key = sedeKeyOf(s.sede);
    if (!key || (a.sede !== "cualquiera" && a.sede !== key)) continue;
    for (const sl of s.slots) {
      if (!levelOk(a, sl.pelotones)) continue;
      const days = sl.days.filter((d) => wanted.includes(franjaOf(DAY_INDEX[d], sl.time)));
      if (days.length) out.push({ sede: key, text: `${days.map((d) => DAY_SHORT[DAY_INDEX[d]]).join(" y ")} ${sl.time} · ${sl.pelotones.join(" · ")}` });
    }
  }
  return out;
}

const blockLine = (b: IngresoBlock) => `${SEDE_LABEL[b.sede]} · ${DAY_SHORT[b.dia_semana]} ${b.hora_inicio.slice(0, 5)}${b.hora_fin ? `–${b.hora_fin.slice(0, 5)}` : ""}`;
const uniq = (xs: string[]) => Array.from(new Set(xs));

/** Pregunta cuando la selección no tiene una combinación compatible: se coordina una alternativa, no se promete un turno. */
export const PREGUNTA_ALTERNATIVA = "Qué alternativa podemos coordinar para mi sede y mis horarios?";

/**
 * Turnos habituales del servicio que coinciden con la sede y la franja elegidas (y, para grupos, con una
 * sede que tenga clase compatible). Un turno habitual sin ninguna fecha posible en los próximos 14 días
 * por los cierres no se muestra. Sin combinación no hay turnos ni enlace: solo consulta.
 */
function bookingFor(a: Answers, ctx: IngresoCtx, slug: string, sedesOk: SedeKey[] | null): Booking | undefined {
  const svc = ctx.services.find((s) => s.slug === slug);
  if (!svc) return undefined;
  const wanted = franjas(a);
  const today = ctx.today ?? todayAR();
  const blocks = ctx.blocks
    .filter((b) => b.slug === slug && hasOpenDate(b.sede, b.dia_semana, b.hora_inicio, today) && (a.sede === "cualquiera" || a.sede === b.sede) && (!sedesOk || sedesOk.includes(b.sede)) && wanted.includes(franjaOf(b.dia_semana, b.hora_inicio)))
    .sort((x, y) => x.dia_semana - y.dia_semana || x.hora_inicio.localeCompare(y.hora_inicio));
  if (!blocks.length) return undefined;
  return { servicio: svc.nombre, precio: svc.precio, moneda: svc.moneda, horarios: uniq(blocks.map(blockLine)), bookUrl: bookingUrl(slug) };
}

const equipo = (motivo: string, pregunta: string): Recommendation =>
  ({ kind: "equipo", titulo: "Lo vemos con vos", motivo, pregunta });

export function recommend(a: Answers, ctx: IngresoCtx): Recommendation {
  if (a.experiencia === "no_se_andar")
    return equipo("Todavía no andás en bici, así que antes de proponerte una clase queremos entender tu punto de partida.", "Tienen alguna propuesta para aprender a andar desde cero?");
  if (a.bici === "ninguna")
    return equipo("Todavía no tenés bici, y para entrenar con nosotros hace falta una de ruta o gravel. Te orientamos antes de que compres o reserves algo.", "Qué bici me recomiendan para empezar?");
  if (a.bici === "mtb" || a.bici === "urbana")
    return equipo("Nuestras clases están pensadas para bici de ruta o gravel. Con tu bici conviene que lo charlemos antes de reservar.", "Puedo sumarme con mi bici o necesito otra?");
  const needsSchedule = a.objetivo === "grupo" || a.objetivo === "tecnica";
  if (needsSchedule && a.sede !== "distancia" && franjas(a).length === 0)
    return equipo("Tus horarios cambian de una semana a otra, y las clases tienen días fijos. Te ayudamos a encontrar la opción que te sirva.", "Qué opción me conviene si mis horarios cambian cada semana?");
  if (a.objetivo === "fondos")
    return { kind: "fondos", titulo: "Los fondos son para alumnos", motivo: "Las salidas de fondo son parte del entrenamiento de quienes ya son alumnos de la escuela, porque se rueda con un grupo y un nivel conocidos.", link: { label: "Quiero ser alumno", to: "/registro" }, pregunta: "Cómo hago para sumarme a los fondos?" };
  if (a.objetivo === "camp")
    return { kind: "camp", titulo: "Mirá las próximas experiencias", motivo: "Buscás un camp o viaje. Cada experiencia tiene su nivel, fechas y condiciones publicadas.", link: { label: "Ver camps y viajes", to: "/eventos" }, pregunta: "Qué camp me recomiendan para mi nivel?" };
  if (a.objetivo === "conocer")
    return { kind: "conocer", titulo: "Conocé la escuela", motivo: "Querés conocernos antes de decidir. Ahí tenés sedes, horarios y las próximas experiencias.", link: { label: "Ir a Conectá", to: "/conecta" }, pregunta: "Puedo acercarme a ver una clase?" };
  if (a.objetivo === "plan" || a.sede === "distancia")
    return { kind: "asesoria", titulo: "Asesoría personalizada", motivo: a.sede === "distancia" ? "Preferís entrenar a distancia: la asesoría te da un plan propio y seguimiento, sin depender de una sede." : "Buscás un plan personal: la asesoría arma tu entrenamiento según tu objetivo y tu semana.", link: { label: "Ver asesoría y tarifas", to: "/asesoria" }, pregunta: "Cómo funciona la asesoría y cuándo podría empezar?" };

  if (a.objetivo === "tecnica") {
    const inicial = a.experiencia === "empiezo";
    // Quien empieza va a la de 90 minutos; si no tiene turno compatible se consulta, no se reemplaza por la común.
    const booking = bookingFor(a, ctx, inicial ? "personalizada-90" : "personalizada", null);
    return { kind: "tecnica", titulo: "Clase individual de técnica", booking, avisos: closureNotices(ctx.today ?? todayAR(), "live"),
      motivo: inicial ? "Estás empezando y buscás técnica y confianza: una clase individual te da tiempo y atención solo para vos." : "Buscás técnica y confianza: en una clase individual se trabaja lo que vos necesitás.",
      pregunta: booking ? "Qué tengo que llevar a la clase?" : PREGUNTA_ALTERNATIVA };
  }

  const slots = matchingSlots(a, ctx.schedule.sedes);
  const sedesOk = uniq(slots.map((s) => s.sede)) as SedeKey[];
  const booking = bookingFor(a, ctx, "clase-evaluatoria", sedesOk);
  if (a.sede === "parque")
    // Parque solo tiene G3, G4 e Inicial: no se habla de G1 a G3 ni se da por hecho en cuál de los tres entra.
    return { kind: "grupo", titulo: "Entrenamiento en grupo en Parque Sarmiento",
      slots, scheduleSource: ctx.schedule.source, avisos: closureNotices(ctx.today ?? todayAR(), ctx.schedule.source), fees: groupFees(ctx.plans), booking,
      motivo: `${a.experiencia === "empiezo" ? "Ya pedaleás y estás empezando" : "Ya rodás y buscás grupo"}: en Parque Sarmiento hay tres grupos, G3, G4 e Inicial, y tu nivel se define en la clase evaluatoria.`,
      pregunta: slots.length && booking ? "En qué grupo de Parque Sarmiento empezaría?" : PREGUNTA_ALTERNATIVA };
  return { kind: "grupo", titulo: a.experiencia === "empiezo" ? "Grupo inicial (G4)" : "Entrenamiento en grupo",
    slots, scheduleSource: ctx.schedule.source, avisos: closureNotices(ctx.today ?? todayAR(), ctx.schedule.source), fees: groupFees(ctx.plans), booking,
    motivo: a.experiencia === "empiezo" ? "Ya pedaleás y estás empezando: el grupo inicial (G4) trabaja técnica y ritmo desde la base." : "Ya rodás y buscás grupo: los pelotones G1 a G3 se arman por nivel, y el tuyo se define en la clase evaluatoria.",
    pregunta: slots.length && booking ? "En qué grupo empezaría?" : PREGUNTA_ALTERNATIVA };
}

const fraseOf = (key: keyof Answers, value: string | undefined) =>
  INGRESO_STEPS.find((s) => s.key === key)?.options.find((o) => o.value === value)?.frase;
const joinY = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);

/** Resumen natural de las respuestas más una pregunta útil. El interesado lo edita y decide si lo envía. */
export function whatsappMessage(a: Answers, pregunta: string): string {
  const perfil = [fraseOf("experiencia", a.experiencia), fraseOf("bici", a.bici), fraseOf("objetivo", a.objetivo)].filter(Boolean) as string[];
  const disp = a.disponibilidad.map((d) => fraseOf("disponibilidad", d)).filter(Boolean) as string[];
  const sede = fraseOf("sede", a.sede);
  const parts = ["Hola, completé la encuesta de ingreso de Reybaud."];
  if (perfil.length) parts.push(`${perfil[0][0].toUpperCase()}${joinY(perfil).slice(1)}.`);
  if (sede || disp.length) parts.push(`${[sede && `${sede[0].toUpperCase()}${sede.slice(1)}`, disp.length && `${sede ? "y puedo" : "Puedo"} ${joinY(disp)}`].filter(Boolean).join(" ")}.`);
  parts.push(pregunta);
  return parts.join(" ");
}
export const whatsappUrl = (text: string) => `https://wa.me/${INGRESO_WHATSAPP}?text=${encodeURIComponent(text.trim())}`;
