import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, Bike, CalendarDays, ChevronRight, Clock, Instagram, MapPin, MessageCircle, Plane } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import logo from "@/assets/logo.png";
import heroPhoto from "@/assets/events/tour-uruguay-largada.jpg.asset.json";
import ConectaNewsletterForm from "@/components/conecta/ConectaNewsletterForm";
import { formatPelotones, slotsByDay } from "@/lib/classSchedules";
import { REFERENCE_LABEL, closureNotices } from "@/lib/publicClassSchedule";
import { todayAR } from "@/lib/scheduledTariff";
import { usePublicSchedule } from "@/hooks/usePublicSchedule";
import {
  CONECTA_EVENT_TYPE_LABEL, CONECTA_INSTAGRAM_URL, CONECTA_WHATSAPP_URL,
  formatConectaEventDate, localToday, pickConectaEvents, type ConectaEvent,
} from "@/lib/conecta";
import { CONECTA_SPONSORS } from "@/lib/conectaSponsors";
import { instagramChannel, instagramQuery } from "@/lib/ingreso";
import { getMarketingConsent, trackMetaEvent } from "@/lib/metaPixel";

/** Franjas diagonales de marca (naranja + celeste), como en el isologo. */
const Stripes = ({ className = "" }: { className?: string }) => (
  <div aria-hidden className={`pointer-events-none absolute flex -skew-x-[24deg] gap-2 ${className}`}>
    <span className="h-full w-5 bg-cyan sm:w-8" />
    <span className="h-full w-5 bg-primary sm:w-8" />
  </div>
);

const linkCard =
  "group flex min-h-[64px] w-full items-center gap-4 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan";

const LinkRow = ({ icon, title, hint, external }: { icon: React.ReactNode; title: string; hint: string; external?: boolean }) => (
  <>
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">{icon}</span>
    <span className="min-w-0 flex-1">
      <span className="block font-heading text-base font-semibold uppercase tracking-wide">{title}</span>
      <span className="block text-sm text-muted-foreground">{hint}</span>
    </span>
    {external
      ? <ArrowUpRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground group-hover:text-primary" />
      : <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground group-hover:text-primary" />}
  </>
);

export default function Conecta() {
  const { search } = useLocation();
  useEffect(() => {
    document.title = "Conectá con Reybaud · Ciclismo Reybaud";
    // Medición existente: solo si la persona ya dio su permiso de publicidad.
    if (getMarketingConsent() === "granted") trackMetaEvent("PageView");
  }, []);

  const events = useQuery({
    queryKey: ["conecta", "eventos-destacados"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("id, title, date, end_date, type, location, image_url, estado_publicacion, is_active, visible_to_students, metadata")
        .eq("is_active", true)
        .eq("visible_to_students", true)
        .eq("estado_publicacion", "publicado")
        .order("date", { ascending: true });
      if (error) throw error;
      return pickConectaEvents((data ?? []) as unknown as ConectaEvent[], localToday());
    },
  });

  const sedes = useQuery({
    queryKey: ["conecta", "sedes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sedes").select("nombre, direccion").eq("activa", true);
      if (error) throw error;
      return data ?? [];
    },
  });
  const schedule = usePublicSchedule();
  const addressOf = (sede: string) =>
    sedes.data?.find((s) => s.nombre?.trim().toLowerCase() === sede.trim().toLowerCase())?.direccion ?? null;

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <header className="relative isolate overflow-hidden">
        <img src={heroPhoto.url} alt="Pelotón de ciclistas rodando en ruta" className="absolute inset-0 -z-20 h-full w-full object-cover object-center" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-background/80 via-background/75 to-background" />
        <Stripes className="-right-6 -top-10 h-56 sm:right-10 sm:h-72" />
        <div className="mx-auto max-w-xl px-5 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
          <img src={logo} alt="Ciclismo Reybaud" width={72} height={72} className="h-[72px] w-[72px]" />
          <p className="mt-10 text-xs font-semibold uppercase tracking-[0.3em] text-cyan">Conectá con Reybaud</p>
          <h1 className="mt-3 font-heading text-[2.6rem] font-bold uppercase leading-[0.95] sm:text-6xl">
            Tu próxima evolución <span className="text-primary">empieza acá.</span>
          </h1>
          <p className="mt-4 max-w-md text-lg text-foreground/85">Entrenamiento, formación, viajes y experiencias sobre dos ruedas.</p>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-10 px-5 pb-[max(3rem,env(safe-area-inset-bottom))]">
        <Link to={`/ingreso${instagramQuery(instagramChannel(search))}`} className="group relative flex min-h-[88px] items-center gap-4 overflow-hidden rounded-2xl border border-cyan/60 bg-card p-5 transition-colors hover:border-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">
          <Stripes className="-right-2 -top-4 h-28 opacity-50" />
          <span className="relative min-w-0 flex-1">
            <span className="block font-heading text-2xl font-bold uppercase leading-tight tracking-wide">Encontrá tu entrenamiento</span>
            <span className="mt-1 block text-sm font-medium text-cyan">5 preguntas · 1 minuto</span>
          </span>
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><ArrowRight aria-hidden className="h-5 w-5" /></span>
        </Link>

        <section aria-labelledby="novedades-titulo" className="relative overflow-hidden rounded-2xl border border-primary/50 bg-card p-5 shadow-[0_0_40px_-12px_hsl(var(--primary)/0.5)]">
          <Stripes className="-bottom-6 -right-3 h-20 opacity-40" />
          <div className="relative">
            <h2 id="novedades-titulo" className="font-heading text-2xl font-bold uppercase tracking-wide">Quiero recibir novedades</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">Viajes, camps, eventos y propuestas de entrenamiento, directo en tu email.</p>
            <ConectaNewsletterForm />
          </div>
        </section>

        <nav aria-label="Accesos" className="space-y-3">
          <Link to="/registro" className={linkCard}>
            <LinkRow icon={<Bike className="h-5 w-5" />} title="Quiero ser alumno" hint="Sumate a la escuela y empezá a entrenar" />
          </Link>
          <Link to="/eventos" className={linkCard}>
            <LinkRow icon={<Plane className="h-5 w-5" />} title="Eventos y viajes" hint="Camps, carreras y experiencias" />
          </Link>
          <a href="#sedes" className={linkCard}>
            <LinkRow icon={<MapPin className="h-5 w-5" />} title="Sedes y horarios" hint="Dónde y cuándo entrenamos" />
          </a>
          <a href={CONECTA_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={linkCard} onClick={() => trackMetaEvent("Contact")}>
            <LinkRow icon={<MessageCircle className="h-5 w-5" />} title="Hablemos" hint="Escribinos por WhatsApp" external />
          </a>
          <a href={CONECTA_INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className={linkCard}>
            <LinkRow icon={<Instagram className="h-5 w-5" />} title="Instagram" hint="@ciclismoreybaud1" external />
          </a>
        </nav>

        {(events.isLoading || (events.data?.length ?? 0) > 0) && (
          <section aria-labelledby="destacados-titulo">
            <div className="flex items-end justify-between gap-3">
              <h2 id="destacados-titulo" className="font-heading text-2xl font-bold uppercase tracking-wide">Próximas experiencias</h2>
              <Link to="/eventos" className="shrink-0 text-sm font-medium text-cyan underline-offset-2 hover:underline">Ver todas</Link>
            </div>
            {events.isLoading ? (
              <p role="status" className="mt-4 text-sm text-muted-foreground">Cargando eventos…</p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {events.data!.map((e) => (
                  <li key={e.id}>
                    <Link to={`/eventos/${e.id}`} className="group block h-full overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">
                      <div className="relative h-32 overflow-hidden bg-secondary">
                        {e.image_url
                          ? <img src={e.image_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                          : <Stripes className="inset-y-0 left-1/2 h-full -translate-x-1/2 opacity-80" />}
                        <span className="absolute left-3 top-3 rounded-full bg-background/85 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-cyan">
                          {CONECTA_EVENT_TYPE_LABEL[e.type] ?? "Evento"}
                        </span>
                      </div>
                      <div className="p-4">
                        <h3 className="font-heading text-lg font-semibold uppercase leading-tight tracking-wide">{e.title}</h3>
                        <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays className="h-4 w-4 shrink-0 text-primary" />{formatConectaEventDate(e)}</p>
                        {e.location && <p className="mt-1 flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{e.location}</p>}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section id="sedes" aria-labelledby="sedes-titulo" className="scroll-mt-6">
          <h2 id="sedes-titulo" className="font-heading text-2xl font-bold uppercase tracking-wide">Sedes y horarios</h2>
          {schedule.isLoading && <p role="status" className="mt-2 text-sm text-muted-foreground">Cargando horarios…</p>}
          {schedule.data?.source === "reference" && <p className="mt-1 text-sm text-cyan">{REFERENCE_LABEL}</p>}
          {schedule.data && closureNotices(todayAR(), schedule.data.source).length > 0 && (
            <ul role="note" className="mt-2 space-y-0.5 rounded-lg border border-cyan/60 bg-cyan/10 p-3 text-sm text-foreground/90">
              {closureNotices(todayAR(), schedule.data.source).map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
          {schedule.data && schedule.data.sedes.length === 0 && (
            <p className="mt-2 text-sm text-muted-foreground">Estamos actualizando los horarios. Escribinos y te decimos qué grupo y día te sirven.</p>
          )}
          <div className="mt-4 space-y-3">
            {(schedule.data?.sedes ?? []).map((schedule) => {
              const address = addressOf(schedule.sede);
              return (
                <article key={schedule.sede} className="rounded-xl border border-border bg-card p-4">
                  <h3 className="flex items-center gap-2 font-heading text-lg font-semibold uppercase tracking-wide"><MapPin className="h-4 w-4 shrink-0 text-cyan" />{schedule.sede}</h3>
                  {address && <p className="mt-1 text-sm text-muted-foreground">{address}</p>}
                  <dl className="mt-3 space-y-2">
                    {slotsByDay(schedule).map((group) => (
                      <div key={group.day} className="border-l-2 border-cyan/40 pl-3">
                        <dt className="font-heading text-xs font-semibold uppercase tracking-widest text-cyan">{group.day}</dt>
                        {group.slots.map((slot) => (
                          <dd key={`${slot.time}-${slot.pelotones.join("/")}`} className="mt-1 flex items-baseline justify-between gap-3 text-sm">
                            <span className="flex items-center gap-1.5 font-medium"><Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />{slot.time}</span>
                            <span className="text-right text-muted-foreground">{formatPelotones(slot.pelotones)}</span>
                          </dd>
                        ))}
                      </div>
                    ))}
                  </dl>
                </article>
              );
            })}
          </div>
          <a href={CONECTA_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-cyan underline-offset-2 hover:underline" onClick={() => trackMetaEvent("Contact")}>
            ¿Dudas sobre qué grupo te conviene? Hablemos <ArrowUpRight className="h-4 w-4" />
          </a>
        </section>

        <section aria-labelledby="sponsors-titulo" className="border-t border-border pt-8 text-center">
          <h2 id="sponsors-titulo" className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Nos acompañan</h2>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {CONECTA_SPONSORS.map((sponsor) => {
              const mark = sponsor.logoUrl
                ? <img src={sponsor.logoUrl} alt={sponsor.name} loading="lazy" className={`max-h-7 w-auto max-w-full object-contain opacity-80 transition-opacity group-hover:opacity-100 ${sponsor.invertToWhite ? "brightness-0 invert" : ""}`} />
                : <span className="font-heading text-base font-semibold uppercase leading-tight tracking-[0.12em] text-foreground/80 transition-colors group-hover:text-foreground">{sponsor.name}</span>;
              const box = "group flex h-16 items-center justify-center rounded-xl border border-border bg-card px-3";
              return (
                <li key={sponsor.name}>
                  {sponsor.url
                    ? <a href={sponsor.url} target="_blank" rel="noopener noreferrer" aria-label={`${sponsor.name} (sitio oficial)`} className={`${box} transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan`}>{mark}</a>
                    : <div className={box}>{mark}</div>}
                </li>
              );
            })}
          </ul>
        </section>

        <footer className="pt-2 text-center text-xs text-muted-foreground">
          <p>Ciclismo Reybaud</p>
          <Link to="/politica-privacidad" className="mt-1 inline-block underline underline-offset-2">Política de privacidad</Link>
        </footer>
      </main>
    </div>
  );
}
