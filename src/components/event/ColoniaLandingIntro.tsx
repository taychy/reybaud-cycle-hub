import type { ReactNode } from "react";
import { ArrowDown, ArrowLeft, Bike, Check, Droplets, Ship, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/currency";

interface Package { id: string; name: string; price: number; currency: string; brunch: boolean; shower: boolean }

// Approved presentation only. Prices and submission permissions always come from the offer RPC.
export default function ColoniaLandingIntro({ image, imageCredit, draft, packages, onBack }: {
  image: ReactNode; imageCredit?: string; draft: boolean; packages: Package[]; onBack: () => void;
}) {
  return <>
    <header className="relative isolate overflow-hidden min-h-[600px] md:min-h-[640px] flex items-end">
      <div className="absolute inset-0">{image}</div>
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/20" />
      <Button aria-label="Volver" variant="outline" size="icon" onClick={onBack} className="absolute top-5 left-5 z-10"><ArrowLeft className="h-4 w-4" /></Button>
      <div className="relative w-full max-w-6xl mx-auto px-6 pb-10 pt-24 md:px-10 md:pb-12">
        {draft && <p className="mb-5 text-xs font-medium text-accent">Borrador · vista privada · solicitudes deshabilitadas</p>}
        <p className="text-sm font-semibold uppercase text-primary mb-4">Domingo 13 diciembre · Uruguay</p>
        <h1 className="text-5xl md:text-7xl font-semibold leading-none">Rodada en Colonia</h1>
        <p className="mt-5 text-lg font-medium text-accent">130 km · 660 m · Ida y vuelta en el día</p>
        <p className="mt-5 max-w-2xl text-base md:text-lg leading-relaxed">Una jornada para conocer de primera mano el circuito del Gran Fondo Colonia 2027, pedalear en grupo y disfrutar de una experiencia con coordinación y asistencia durante el recorrido.</p>
        <p className="mt-4 text-sm text-foreground/80">Organizan Scott y Tour Uruguay, con la participación de Ciclismo Reybaud.</p>
        <Button asChild className="mt-7 h-auto py-3 whitespace-normal"><a href="#opciones">Ver opciones y consultar disponibilidad <ArrowDown className="ml-2 h-4 w-4 shrink-0" /></a></Button>
        <p className="mt-5 max-w-2xl text-xs text-foreground/60">{imageCredit || "Imagen ilustrativa de Tour Uruguay · eSport; no corresponde necesariamente a la edición de Colonia"}</p>
      </div>
    </header>
    <div className="max-w-6xl mx-auto px-6 md:px-10">
      <section className="py-12 md:py-16 border-b border-border" aria-labelledby="colonia-services">
        <p className="text-xs uppercase text-accent font-semibold mb-3">Incluido en todas las opciones</p>
        <h2 id="colonia-services" className="text-3xl md:text-4xl">Durante la rodada</h2>
        <div className="grid md:grid-cols-3 gap-8 mt-8">
          {[
            { icon: Bike, title: "Coordinación del grupo", text: "Ciclismo Reybaud acompaña la salida y coordina al grupo durante el recorrido." },
            { icon: Droplets, title: "Hidratación y abastecimiento", text: "Junto a Tour Uruguay, tendremos agua, isotónico, fruta, maní, pasas y galletitas durante la rodada." },
            { icon: Wrench, title: "Asistencia mecánica", text: "Scott Store San Isidro estará a cargo del puesto mecánico y la asistencia durante el recorrido." },
          ].map(({ icon: Icon, title, text }) => <article key={title} className="space-y-3"><Icon className="h-7 w-7 text-primary" aria-hidden="true" /><h3 className="text-xl">{title}</h3><p className="text-sm text-foreground/75 leading-relaxed">{text}</p></article>)}
        </div>
      </section>
      <section id="opciones" className="py-12 md:py-16 scroll-mt-6" aria-labelledby="colonia-packages">
        <h2 id="colonia-packages" className="text-3xl md:text-4xl">Elegí tu experiencia</h2>
        <p className="mt-3 text-sm text-foreground/75">Todas las opciones incluyen la rodada, coordinación del grupo, hidratación, abastecimiento y asistencia mecánica.</p>
        <div className="grid md:grid-cols-3 gap-4 mt-8">
          {packages.map((p, index) => <article key={p.id} className={`rounded-lg border p-6 flex flex-col ${p.shower ? "border-primary bg-card" : "border-border bg-card"}`}>
            <span className="text-xs text-accent font-medium">0{index + 1} / EXPERIENCIA</span>
            <h3 className="text-2xl mt-4 min-h-16">{p.name}</h3>
            <p className="text-4xl font-heading mt-5">{formatPrice(p.price, p.currency)}</p><p className="text-xs text-muted-foreground mt-1">Por ciclista · valor estimado</p>
            <p className="text-sm leading-relaxed mt-6 flex-1">{p.shower ? "Rodada, brunch y habitación compartida para ducharte y cambiarte." : p.brunch ? "Rodada y brunch en Hotel Costa Colonia. Sin ducha." : "Rodada y servicios en ruta. Sin brunch ni ducha."}</p>
            <p className="flex items-center gap-2 text-xs text-accent mt-5"><Check className="h-4 w-4 shrink-0" />{p.shower ? "Ducha/cambio · sin pernocte" : p.brunch ? "Brunch post rodada" : "Todos los servicios en ruta"}</p>
            <Button asChild variant={p.shower ? "default" : "outline"} className="mt-6"><a href="#reserva">Consultar disponibilidad <ArrowDown className="ml-2 h-4 w-4" /></a></Button>
          </article>)}
        </div>
        <p className="mt-5 text-sm text-foreground/75 border-l-2 border-accent pl-4 leading-relaxed">La disponibilidad se consulta. Te confirmamos por WhatsApp si hay cupo, especialmente para las opciones con brunch. Enviar el formulario no reserva un lugar. Valores estimados por persona; transporte por separado y sin pernocte.</p>
      </section>
      <section className="border-y border-border py-10 md:py-12 grid md:grid-cols-[1fr_2fr] gap-6 items-center" aria-labelledby="colonia-benefit">
        <div><p className="text-xs text-accent uppercase">Beneficio para participantes</p><p className="text-6xl md:text-7xl font-heading text-primary mt-3">20% OFF</p></div>
        <div><h2 id="colonia-benefit" className="text-3xl">Gran Fondo Colonia 2027</h2><p className="text-accent mt-2">21 de febrero de 2027</p><p className="mt-4 text-sm leading-relaxed">Si participás de nuestra rodada, recibís un voucher con un 20% de descuento para inscribirte al Gran Fondo Colonia 2027.</p><h3 className="mt-4 text-lg">¿Elegiste una opción con brunch?</h3><p className="text-sm mt-1">Después de pedalear, te anotamos ahí mismo al Gran Fondo para que puedas aprovechar el descuento.</p><p className="text-xs text-muted-foreground mt-4">La inscripción a la carrera no está incluida en el precio de la rodada. El descuento se gestiona al inscribirte; no se aplica automáticamente.</p></div>
      </section>
      <section className="py-10 md:py-12" aria-labelledby="colonia-travel">
        <div className="flex items-center gap-3"><Ship className="h-5 w-5 text-accent" /><h2 id="colonia-travel" className="text-2xl">Buquebus previsto</h2></div>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-6 mt-6">{[["Presentación · Buenos Aires", "08:00"], ["Salida · Buenos Aires", "08:30"], ["Llegada · Uruguay", "10:15"], ["Regreso", "22:40"]].map(([label, time]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-2xl font-heading mt-1">{time}</dd></div>)}</dl>
        <p className="text-sm text-foreground/75 mt-5">Todos los horarios y el traslado local están pendientes de confirmación. Los pasajes no están incluidos.</p>
      </section>
    </div>
  </>;
}