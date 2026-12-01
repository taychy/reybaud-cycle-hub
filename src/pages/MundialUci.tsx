import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, ExternalLink, MapPin, Mountain, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import logo from "@/assets/logo.png";
import MundialNewsCard from "@/components/mundial/MundialNewsCard";
import { useMundialNews } from "@/hooks/useMundialNews";
import {
  MUNDIAL_CATEGORIES, MUNDIAL_CATEGORY_LABEL, MUNDIAL_COURSES, UCI_SOURCES,
  isMundialFilter, pickFeatured, publicMundialNews, type MundialFilter,
} from "@/lib/mundialNews";

const FILTERS: { key: MundialFilter; label: string }[] = [
  { key: "todas", label: "Todas" },
  ...MUNDIAL_CATEGORIES.map((c) => ({ key: c as MundialFilter, label: MUNDIAL_CATEGORY_LABEL[c] })),
];

const Src = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent font-medium hover:underline">
    {children} <ExternalLink className="h-3.5 w-3.5" />
  </a>
);

export default function MundialUci() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("cat");
  const filter: MundialFilter = isMundialFilter(raw) ? raw : "todas";
  const { data, isLoading } = useMundialNews();
  const list = publicMundialNews(data?.items ?? [], filter);
  const featured = pickFeatured(list);
  const rest = list.filter((n) => n !== featured);

  useEffect(() => { document.title = "Mundial UCI Gran Fondo 2027 · Ciclismo Reybaud"; }, []);

  const setFilter = (k: MundialFilter) => {
    const next = new URLSearchParams(params);
    if (k === "todas") next.delete("cat"); else next.set("cat", k);
    setParams(next, { replace: true });
  };

  const share = () => {
    const url = `${window.location.origin}/mundial-uci`;
    const text = `El camino al Mundial UCI Gran Fondo 2027 · ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  return (
    <div className="min-h-screen bg-background text-foreground pb-16">
      <header className="relative overflow-hidden bg-gradient-to-br from-background via-secondary to-background">
        <div aria-hidden className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-primary/25 blur-3xl" />
        <div aria-hidden className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
        <div className="relative max-w-3xl mx-auto px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-10">
          <div className="flex items-center justify-between">
            <Link to="/eventos" className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" />Eventos</Link>
            <img src={logo} alt="Ciclismo Reybaud" className="h-8 w-auto" />
          </div>
          <p className="mt-8 text-xs uppercase tracking-[0.25em] text-accent font-semibold">Reybaud · Mundial UCI Gran Fondo 2027</p>
          <h1 className="mt-2 text-4xl sm:text-5xl font-heading font-bold uppercase leading-none">El camino<br /><span className="text-primary">al Mundial</span></h1>
          <div className="mt-5 space-y-1.5 text-sm">
            <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" />Thônes – La Clusaz, Haute-Savoie (Francia)</p>
            <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-primary" />Competencias: 22 y 24 de agosto de 2027</p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild><a href="#noticias">Ver novedades</a></Button>
            <Button variant="outline" onClick={share}><Share2 className="h-4 w-4" />Compartir por WhatsApp</Button>
          </div>
          <p className="mt-4 text-[11px] text-muted-foreground">Sitio informativo de Ciclismo Reybaud. No es un canal oficial de la UCI. Fuente: <Src href={UCI_SOURCES.courses}>UCI Gran Fondo World Series</Src></p>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 space-y-10 mt-8">
        <section aria-labelledby="circuitos">
          <h2 id="circuitos" className="text-xl font-heading font-bold uppercase">Circuitos</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {MUNDIAL_COURSES.map((c) => (
              <div key={c.name} className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">{c.date}</p>
                <p className="font-heading font-bold text-lg">{c.name}</p>
                <p className="mt-1 text-2xl font-heading text-primary">{c.km}</p>
                <p className="flex items-center gap-1 text-sm text-muted-foreground"><Mountain className="h-4 w-4" />{c.gain}</p>
                {c.note && <p className="mt-1 text-xs text-accent">{c.note}</p>}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Según la presentación oficial del 01/10/2026. <Src href={UCI_SOURCES.courses}>Ver fuente</Src></p>
        </section>

        <section id="noticias" aria-labelledby="novedades" className="scroll-mt-4">
          <h2 id="novedades" className="text-xl font-heading font-bold uppercase">Novedades</h2>
          <div role="group" aria-label="Filtrar noticias" className="mt-3 flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {FILTERS.map((f) => (
              <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} className="shrink-0">{f.label}</Button>
            ))}
          </div>
          <div className="mt-4 space-y-3">
            {isLoading ? <p className="text-sm text-muted-foreground">Cargando novedades…</p>
              : list.length === 0 ? <p className="text-sm text-muted-foreground">No hay novedades en esta categoría.</p>
              : (<>
                  {featured && <MundialNewsCard item={featured} featured />}
                  <div className="grid gap-3 sm:grid-cols-2">{rest.map((n) => <MundialNewsCard key={n.id} item={n} />)}</div>
                </>)}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">Resúmenes propios de Reybaud. Para el contenido completo, leé siempre la fuente.</p>
        </section>

        <section aria-labelledby="clasificar" className="rounded-2xl border border-border bg-card p-5">
          <h2 id="clasificar" className="text-xl font-heading font-bold uppercase">Cómo clasificar</h2>
          <ul className="mt-3 space-y-2 text-sm list-disc pl-5">
            <li>Clasifica el <strong>25% mejor</strong> de los participantes que largaron en cada categoría de edad, redondeado hacia arriba.</li>
            <li>Los <strong>3 primeros</strong> de cada categoría también clasifican.</li>
            <li>Solo cuentan quienes <strong>finalizan</strong> la prueba, y todo está sujeto a validación de la UCI.</li>
          </ul>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
            <div className="rounded-xl bg-secondary p-3"><p className="font-semibold">Resultado de carrera</p><p className="text-muted-foreground">La posición en la clasificación de cada evento. No te clasifica por sí solo.</p></div>
            <div className="rounded-xl bg-secondary p-3"><p className="font-semibold">Clasificación oficial</p><p className="text-muted-foreground">Solo el listado oficial de la UCI confirma quién está clasificado.</p></div>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">Las categorías por edad y las reglas tienen matices. Consultá siempre el reglamento 2027: <Src href={UCI_SOURCES.uciRegulations}>Reglamento UCI</Src> · <Src href={UCI_SOURCES.gfwsRegulations}>Reglamento World Series</Src></p>
        </section>

        <section aria-labelledby="reybaud" className="rounded-2xl bg-gradient-to-br from-primary/15 to-accent/10 border border-primary/30 p-5">
          <h2 id="reybaud" className="text-xl font-heading font-bold uppercase">Reybaud rumbo al Mundial</h2>
          <p className="mt-2 text-sm">Seguimos como comunidad el camino de quienes entrenan con nosotros hacia 2027. Acá vas a encontrar novedades de Reybaud; la clasificación de cada ciclista la confirma únicamente el listado oficial.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><a href={UCI_SOURCES.calendar} target="_blank" rel="noopener noreferrer">Calendario oficial <ExternalLink className="h-3.5 w-3.5" /></a></Button>
            <Button asChild variant="outline" size="sm"><a href={UCI_SOURCES.qualified} target="_blank" rel="noopener noreferrer">Lista oficial de clasificados <ExternalLink className="h-3.5 w-3.5" /></a></Button>
            <Button variant="ghost" size="sm" onClick={() => setFilter("reybaud")}>Ver novedades Reybaud</Button>
          </div>
        </section>
      </main>
    </div>
  );
}
