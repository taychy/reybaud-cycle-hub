import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, MessageCircle, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import logo from "@/assets/logo.png";
import heroPhoto from "@/assets/events/tour-uruguay-largada.jpg.asset.json";
import { Textarea } from "@/components/ui/textarea";
import { formatPrice } from "@/lib/currency";
import { fetchPublicSchedule } from "@/lib/publicClassSchedule";
import { DEMO_CTX, INGRESO_DEMO_LABEL, isIngresoDemo } from "@/lib/ingresoDemo";
import { useTarifasVigentes } from "@/hooks/useTarifasVigentes";
import { isCatalogSellable } from "@/lib/programCatalogVisibility";
import { isInternalCatalogPlan, todayAR } from "@/lib/scheduledTariff";
import {
  EMPTY_ANSWERS, INGRESO_STEPS, INGRESO_WHATSAPP, SEDE_LABEL, instagramChannel, instagramQuery, isStepAnswered, recommend, sedeKeyOf, whatsappMessage, whatsappUrl, withInstagramChannel,
  type Answers, type IgChannel, type IngresoBlock, type IngresoCtx, type IngresoPlan, type IngresoService, type Recommendation,
} from "@/lib/ingreso";

const SLUGS = ["clase-evaluatoria", "personalizada", "personalizada-90"];
const Stripes = ({ className = "" }: { className?: string }) => (
  <div aria-hidden className={`pointer-events-none absolute flex -skew-x-[24deg] gap-2 ${className}`}>
    <span className="h-full w-5 bg-cyan sm:w-8" /><span className="h-full w-5 bg-primary sm:w-8" />
  </div>
);
const primaryBtn = "inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-heading text-base font-semibold uppercase tracking-wide text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan disabled:opacity-40";
const ghostBtn = "inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan disabled:opacity-40";
const card = "rounded-xl border border-border bg-card p-4";

/** Catálogo público ya visible en /asesoria y /reservar: sedes, servicios y planes activos. */
async function loadCatalog() {
  const [sedes, servs, planes] = await Promise.all([
    supabase.from("sedes").select("id, nombre").eq("activa", true),
    supabase.from("servicios_turnera").select("id, slug, nombre, precio, moneda").eq("activo", true).in("slug", SLUGS),
    supabase.from("planes")
      .select("id, nombre, precio, moneda, clases_por_semana, frecuencia, categoria, tipo, tipo_consumo, es_programa_cerrado, landing_public, fecha_inicio_inscripcion, fecha_fin_inscripcion, fecha_cierre_inscripcion")
      .eq("activo", true).eq("visibilidad", "visible"),
  ]);
  if (sedes.error || servs.error || planes.error) throw sedes.error ?? servs.error ?? planes.error;
  const services = (servs.data ?? []) as unknown as IngresoService[];
  const sedeKey = new Map((sedes.data ?? []).map((s) => [s.id, sedeKeyOf(s.nombre)] as const));
  let blocks: IngresoBlock[] = [];
  if (services.length) {
    const { data, error } = await supabase.from("disponibilidad_coaches")
      .select("servicio_id, coach_id, dia_semana, hora_inicio, hora_fin, sede_id, fecha_excepcional")
      .eq("activo", true).is("fecha_excepcional", null).in("servicio_id", services.map((s) => s.id));
    if (error) throw error;
    // Igual que la turnera: solo cuentan los bloques de profesores activos.
    const coaches = await supabase.rpc("get_coaches_public" as any);
    if (coaches.error) throw coaches.error;
    const activos = new Set(((coaches.data ?? []) as any[]).filter((c) => c.estado === "activo").map((c) => c.id));
    blocks = (data ?? []).filter((d) => activos.has(d.coach_id)).flatMap((d) => {
      const sede = sedeKey.get(d.sede_id as string); const svc = services.find((s) => s.id === d.servicio_id);
      return sede && svc ? [{ slug: svc.slug, sede, dia_semana: Number(d.dia_semana), hora_inicio: String(d.hora_inicio), hora_fin: String(d.hora_fin) }] : [];
    });
  }
  const plans = ((planes.data ?? []) as unknown as IngresoPlan[]).filter((p) => !isInternalCatalogPlan(p) && isCatalogSellable(p as any));
  return { services, blocks, plans };
}

function Result({ answers, rec, loading, demo, igChannel, customMessage, onMessage, onRestart, onBack }: {
  answers: Answers; rec: Recommendation; loading: boolean; demo: boolean; igChannel: IgChannel | null;
  customMessage: string | null; onMessage: (m: string | null) => void; onRestart: () => void; onBack: () => void;
}) {
  const suggested = useMemo(() => whatsappMessage(answers, rec.pregunta), [answers, rec.pregunta]);
  const message = customMessage ?? suggested;
  const canSend = message.trim().length > 0;
  // Simulación: cada botón explica el próximo paso en lugar de navegar o abrir WhatsApp.
  const [note, setNote] = useState<{ at: "link" | "whatsapp"; text: string } | null>(null);
  const Note = ({ at }: { at: "link" | "whatsapp" }) => note?.at === at
    ? <p role="status" className="mt-2 whitespace-pre-line rounded-lg border border-cyan/60 bg-cyan/10 p-3 text-sm text-foreground">{note.text}</p> : null;
  const waBtn = "mt-3 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-cyan px-5 font-heading text-base font-semibold uppercase tracking-wide text-cyan transition-colors hover:bg-cyan/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan disabled:opacity-40";
  const b = rec.booking;
  const bookUrl = b ? withInstagramChannel(b.bookUrl, igChannel) : "";
  const turnosLabel = rec.kind === "grupo" ? "Ver turnos de evaluatoria" : "Ver turnos";
  return (
    <section aria-labelledby="resultado-titulo" className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-primary/50 bg-card p-5">
        <Stripes className="-bottom-6 -right-3 h-20 opacity-40" />
        <p className="relative text-xs font-semibold uppercase tracking-[0.3em] text-cyan">Tu devolución</p>
        <p className="relative mt-3 text-base text-foreground/90">{rec.motivo}</p>
        <h2 id="resultado-titulo" className="relative mt-4 font-heading text-3xl font-bold uppercase leading-tight">{rec.titulo}</h2>
      </div>

      {loading && <p role="status" className="text-sm text-muted-foreground">Buscando horarios y tarifas vigentes…</p>}

      {rec.kind === "grupo" && !loading && (
        <div className={card}>
          <h3 className="font-heading text-lg font-semibold uppercase tracking-wide">Horario regular</h3>
          {rec.slots?.length ? (
            <ul className="mt-2 space-y-1.5 text-sm">
              {rec.slots.map((s) => <li key={`${s.sede}-${s.text}`} className="border-l-2 border-cyan/40 pl-3"><span className="font-medium">{SEDE_LABEL[s.sede]}</span> · <span className="text-muted-foreground">{s.text}</span></li>)}
            </ul>
          ) : <p className="mt-2 text-sm text-muted-foreground">No encontramos una clase regular que coincida con tu sede y tus horarios. Escribinos y coordinamos una alternativa.</p>}
          {rec.scheduleSource === "reference" && <p className="mt-3 text-xs text-muted-foreground">Horarios de referencia de diciembre. El equipo te confirma el grupo y la fecha de inicio.</p>}
        </div>
      )}
      {!!rec.avisos?.length && !loading && (
        <div role="note" className="rounded-xl border border-cyan/60 bg-cyan/10 p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan">Cierres de estas semanas</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-foreground/90">{rec.avisos.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}

      {rec.kind === "grupo" && !loading && (
        <div className={card}>
          <h3 className="font-heading text-lg font-semibold uppercase tracking-wide">Cuota mensual</h3>
          {rec.fees?.length ? (
            <dl className="mt-2 space-y-1.5 text-sm">
              {rec.fees.map((f) => <div key={f.label} className="flex items-baseline justify-between gap-3"><dt className="text-muted-foreground">{f.label}</dt><dd className="font-medium">{formatPrice(f.precio, f.moneda)}</dd></div>)}
            </dl>
          ) : <p className="mt-2 text-sm text-muted-foreground">Consultanos la cuota vigente.</p>}
        </div>
      )}

      {b && !loading && (
        <div className={card}>
          <h3 className="font-heading text-lg font-semibold uppercase tracking-wide">{rec.kind === "grupo" ? "Clase evaluatoria" : b.servicio}</h3>
          {rec.kind === "grupo" && <p className="mt-1 text-sm text-muted-foreground">Es el primer paso para entrar a un grupo. Se paga una sola vez, aparte de la cuota mensual.</p>}
          {b.precio != null && <p className="mt-2 text-sm">Valor único: <span className="font-medium">{formatPrice(Number(b.precio), b.moneda)}</span></p>}
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-cyan">Horarios habituales que coinciden con tu selección</p>
          <ul className="mt-1 space-y-1 text-sm text-muted-foreground">{b.horarios.map((h) => <li key={h}>{h}</li>)}</ul>
          <a href={demo ? `https://reybaud-app.com${bookUrl}` : bookUrl} target="_blank" rel="noopener noreferrer" className={`${primaryBtn} mt-4`}>
            {turnosLabel} <ArrowRight aria-hidden className="h-4 w-4" />
          </a>
          {demo && <p className="mt-2 text-xs text-cyan">Se abre la turnera real en otra pestaña. Ver los turnos no hace una reserva.</p>}
          <p className="mt-2 text-xs text-muted-foreground">El cupo, la fecha y el precio final los confirma la turnera al reservar.</p>
        </div>
      )}
      {(rec.kind === "grupo" || rec.kind === "tecnica") && !b && !loading && (
        <p className={`${card} text-sm text-muted-foreground`}>
          {rec.kind === "grupo" ? "Clase evaluatoria: no" : "No"} vemos un turno habitual que coincida con tu sede y tus horarios. Escribinos y coordinamos una alternativa antes de reservar.
        </p>
      )}

      {rec.link && (demo ? (
        <button type="button" className={primaryBtn}
          onClick={() => setNote({ at: "link", text: `Próximo paso: se abre ${rec.link!.to}.\nEn la simulación no se navega.` })}>
          {rec.link.label} <ArrowRight aria-hidden className="h-4 w-4" />
        </button>
      ) : <Link to={rec.link.to} className={primaryBtn}>{rec.link.label} <ArrowRight aria-hidden className="h-4 w-4" /></Link>)}
      <Note at="link" />

      <div className={card}>
        <label htmlFor="ingreso-mensaje" className="font-heading text-lg font-semibold uppercase tracking-wide">Hablá con el equipo</label>
        <p className="mt-1 text-sm text-muted-foreground">Armamos este mensaje con tus respuestas. Editalo como quieras: no se envía nada hasta que lo mandes vos desde WhatsApp.</p>
        <Textarea id="ingreso-mensaje" value={message} onChange={(e) => onMessage(e.target.value)} rows={5} maxLength={600} className="mt-3 text-base" />
        {customMessage != null && <button type="button" onClick={() => onMessage(null)} className={`${ghostBtn} mt-1 px-0`}><RotateCcw aria-hidden className="h-4 w-4" /> Volver al mensaje sugerido</button>}
        {!canSend && <p className="mt-2 text-sm text-muted-foreground">Escribí tu mensaje para poder abrir WhatsApp.</p>}
        {demo || !canSend ? (
          <button type="button" disabled={!canSend} className={waBtn}
            onClick={() => setNote({ at: "whatsapp", text: `Próximo paso: se abre WhatsApp con el +${INGRESO_WHATSAPP} y este mensaje listo para que la persona lo envíe:\n«${message.trim()}»\nEn la simulación no se abre WhatsApp ni se envía nada.` })}>
            <MessageCircle aria-hidden className="h-5 w-5" /> Abrir WhatsApp
          </button>
        ) : (
          <a href={whatsappUrl(message)} target="_blank" rel="noopener noreferrer" className={waBtn}>
            <MessageCircle aria-hidden className="h-5 w-5" /> Abrir WhatsApp
          </a>
        )}
        <Note at="whatsapp" />
      </div>

      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} className={ghostBtn}><ArrowLeft aria-hidden className="h-4 w-4" /> Cambiar respuestas</button>
        <button type="button" onClick={onRestart} className={ghostBtn}><RotateCcw aria-hidden className="h-4 w-4" /> Reiniciar</button>
      </div>
      {!demo && (
        <p className="text-center text-sm text-muted-foreground">
          <Link to="/registro" className="underline underline-offset-2">Quiero ser alumno</Link> · <Link to="/conecta" className="underline underline-offset-2">Volver a Conectá</Link>
        </p>
      )}
    </section>
  );
}

export default function Ingreso() {
  // Las respuestas viven solo en este estado: no se guardan ni se envían a ningún lado.
  const [answers, setAnswers] = useState<Answers>(EMPTY_ANSWERS);
  const [stepIndex, setStepIndex] = useState(0);
  // Mensaje de WhatsApp editado por la persona: se respeta aunque cambie la devolución, hasta reiniciar.
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  const search = useLocation().search;
  const demo = isIngresoDemo(window.location.hostname, search);
  const igChannel = instagramChannel(search);
  useEffect(() => { document.title = "Encontrá tu entrenamiento · Ciclismo Reybaud"; }, []);

  const done = stepIndex >= INGRESO_STEPS.length;
  // En simulación no se consulta nada: los datos de prueba son fijos y separados del catálogo real.
  const schedule = useQuery({ queryKey: ["public-class-schedule"], staleTime: 10 * 60_000, queryFn: () => fetchPublicSchedule(), enabled: !demo });
  const catalog = useQuery({ queryKey: ["ingreso", "catalogo"], queryFn: loadCatalog, enabled: done && !demo, staleTime: 5 * 60_000 });
  const today = todayAR();
  const planTarifas = useTarifasVigentes("plan", (catalog.data?.plans ?? []).map((p) => p.id), today);
  const servTarifas = useTarifasVigentes("servicio_turnera", (catalog.data?.services ?? []).map((s) => s.id), today);

  const ctx: IngresoCtx = useMemo(() => demo ? DEMO_CTX : ({
    schedule: schedule.data ?? { source: "none", sedes: [] },
    blocks: catalog.data?.blocks ?? [], today,
    // Tarifa vigente del servidor cuando existe; si no, la de catálogo.
    services: (catalog.data?.services ?? []).map((s) => ({ ...s, precio: servTarifas[s.id] ?? s.precio })),
    plans: (catalog.data?.plans ?? []).map((p) => ({ ...p, precio: Number(planTarifas[p.id] ?? p.precio) })),
  }), [demo, schedule.data, catalog.data, planTarifas, servTarifas, today]);

  const step = INGRESO_STEPS[Math.min(stepIndex, INGRESO_STEPS.length - 1)];
  const restart = () => { setAnswers(EMPTY_ANSWERS); setStepIndex(0); setCustomMessage(null); };
  const choose = (value: string) => {
    if (step.multi) {
      const cur = answers.disponibilidad as string[];
      setAnswers({ ...answers, disponibilidad: (cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]) as Answers["disponibilidad"] });
    } else {
      setAnswers({ ...answers, [step.key]: value });
      setStepIndex(stepIndex + 1);
    }
  };
  const selected = (value: string) => step.multi ? (answers.disponibilidad as string[]).includes(value) : answers[step.key] === value;

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <header className="relative isolate overflow-hidden">
        <img src={heroPhoto.url} alt="Pelotón de ciclistas rodando en ruta" className="absolute inset-0 -z-20 h-full w-full object-cover object-center" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-background/80 via-background/80 to-background" />
        <Stripes className="-right-6 -top-10 h-44 sm:right-10" />
        <div className="mx-auto max-w-xl px-5 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <Link to={demo ? "/ingreso?demo=1" : `/conecta${instagramQuery(igChannel)}`} aria-label="Ciclismo Reybaud, volver a Conectá" className="inline-block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">
            <img src={logo} alt="" width={56} height={56} className="h-14 w-14" />
          </Link>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.3em] text-cyan">5 preguntas · 1 minuto</p>
          <h1 className="mt-2 font-heading text-4xl font-bold uppercase leading-[0.95] sm:text-5xl">Encontrá tu <span className="text-primary">entrenamiento.</span></h1>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-5 pb-[max(3rem,env(safe-area-inset-bottom))]">
        {demo && <p role="note" className="mb-4 rounded-lg border border-cyan bg-cyan/10 px-3 py-2 text-center text-sm font-semibold text-cyan">{INGRESO_DEMO_LABEL}</p>}
        {done ? (
          <Result answers={answers} rec={recommend(answers, ctx)} loading={!demo && (catalog.isLoading || schedule.isLoading)}
            demo={demo} igChannel={igChannel} customMessage={customMessage} onMessage={setCustomMessage}
            onRestart={restart} onBack={() => setStepIndex(INGRESO_STEPS.length - 1)} />
        ) : (
          <section aria-labelledby="paso-titulo">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span>Paso {stepIndex + 1} de {INGRESO_STEPS.length}</span>
              <button type="button" onClick={restart} className={ghostBtn} disabled={stepIndex === 0 && !isStepAnswered(step, answers)}><RotateCcw aria-hidden className="h-4 w-4" /> Reiniciar</button>
            </div>
            <div role="progressbar" aria-label="Avance de la encuesta" aria-valuemin={0} aria-valuemax={INGRESO_STEPS.length} aria-valuenow={stepIndex} className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-primary transition-all" style={{ width: `${(stepIndex / INGRESO_STEPS.length) * 100}%` }} />
            </div>
            <h2 id="paso-titulo" className="mt-6 font-heading text-2xl font-bold uppercase leading-tight tracking-wide">{step.title}</h2>
            {step.hint && <p className="mt-1 text-sm text-muted-foreground">{step.hint}</p>}
            <div role="group" aria-labelledby="paso-titulo" className="mt-4 space-y-3">
              {step.options.map((o) => {
                const on = selected(o.value);
                return (
                  <button key={o.value} type="button" aria-pressed={on} onClick={() => choose(o.value)}
                    className={`flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan ${on ? "border-primary bg-primary/15" : "border-border bg-card hover:border-primary/60"}`}>
                    {o.label}
                    <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{on && <Check className="h-4 w-4" />}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-6 flex items-center justify-between gap-3">
              <button type="button" onClick={() => setStepIndex(stepIndex - 1)} disabled={stepIndex === 0} className={ghostBtn}><ArrowLeft aria-hidden className="h-4 w-4" /> Atrás</button>
              {(step.multi || isStepAnswered(step, answers)) && (
                <button type="button" onClick={() => setStepIndex(stepIndex + 1)} disabled={!isStepAnswered(step, answers)} className={`${primaryBtn} w-auto`}>
                  {stepIndex === INGRESO_STEPS.length - 1 ? "Ver mi devolución" : "Siguiente"} <ArrowRight aria-hidden className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
