import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowRight, Bike, CalendarDays, Check, MapPin, Mountain, Users, Utensils, BedDouble } from "lucide-react";
import logo from "@/assets/logo.png";
import scenery from "@/assets/events/san-luis-sierras.jpg.asset.json";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import TripConsumerRequestControls from "@/components/reservation/TripConsumerRequestControls";
import SanLuisCommercialStatus from "@/components/event/SanLuisCommercialStatus";
import TripAssistedBookingForm from "@/components/event/TripAssistedBookingForm";
import TripParticipantRecovery from "@/components/event/TripParticipantRecovery";
import { CampKey, SAN_LUIS_INTAKE_ENABLED, sanLuisCamps, sanLuisPackages } from "@/lib/sanLuisPreRegistration";
import { sanLuisIncludedServices, sanLuisExcludedServices } from "@/lib/sanLuisConfirmedServices";
import { formatPrice } from "@/lib/currency";
import { useTripNativeFlow } from "@/hooks/useTripNativeFlow";
import { useTripAssistedOffers, type AssistedOfferEntry } from "@/hooks/useTripAssistedOffers";
import { capacityLabel, places, useSanLuisCapacity } from "@/hooks/useSanLuisCapacity";
import { assistedStageLabel } from "@/lib/tripAssistedSale";

/** Price of the active stage, read from the server; never a fixed amount. */
function OfferPrice({ entry }: { entry: AssistedOfferEntry }) {
  if (entry.status === "ready") return <>{formatPrice(entry.offer.price, "ARS")}</>;
  return <span role="status" className="text-base font-body font-normal text-muted-foreground">{entry.status === "loading" ? "Consultando precio…" : "Precio a confirmar"}</span>;
}
const stageOf = (entry: AssistedOfferEntry) => entry.status === "ready" ? assistedStageLabel(entry.offer.stage_nombre) : null;

// Copy for trips whose reservations do not expire (circuito de Eventos y Viajes habilitado).
const confirmFaqNoExpiry = "Al completar los datos y aceptar las condiciones se crea una reserva pendiente de seña y tu plaza queda reservada, sin vencimiento automático. Los medios de pago de Viajes quedan disponibles en tu enlace privado. La reserva queda confirmada al acreditar la seña del 30% y las cuotas que ya hayan vencido. Un comprobante sin verificar no confirma pago.";

const faqs = [
  ["¿Cuándo queda confirmada mi reserva?", "Al completar los datos y aceptar las condiciones se crea una reserva pendiente de seña, con plaza retenida durante 48 horas. Administración valida identidad y alojamiento y habilita las instrucciones de transferencia de Viajes en tu enlace privado. La reserva queda confirmada al acreditar la seña del 30% y las cuotas que ya hayan vencido. Un comprobante sin verificar no confirma pago."],
  ["¿Cuáles son las fechas y el checkout?", "El camp completo va del lunes 18 al domingo 24 de enero de 2027 (7 días, 6 noches). El Mini Camp va del jueves 21 al domingo 24 (4 días, 3 noches). En ambos, el checkout es el domingo. Los horarios y recorridos se comunicarán cuando estén confirmados."],
  ["¿Puedo ir con un acompañante?", "Podés indicarlo en el comentario. Las tarifas mostradas son por ciclista; la propuesta y disponibilidad para acompañantes se consultan por separado. No damos por confirmada su plaza."],
  ["¿Qué comidas contempla cada modalidad?", "Doble, individual y cabaña con pensión completa contemplan desayuno, almuerzo y cena. La cabaña sin pensión no contempla almuerzo ni cena. El desayuno está incluido en todos los paquetes, también en cabaña: el hotel lo incluye con cada noche."],
  ["¿Cómo se distribuyen las habitaciones y cabañas?", "La doble es para 2 personas, la individual para 1 y la cabaña para 3. No se ofrecen habitaciones triples convencionales. Las dos tarifas de cabaña comparten el mismo inventario físico, no son cupos adicionales. La distribución se coordina según disponibilidad; el precio es por ciclista, no por habitación."],
  ["¿Puedo llegar el domingo 17 de enero?", "Solo para el camp completo podés expresar interés en una noche extra el domingo 17/01. Su precio y disponibilidad están pendientes del hotel. No está incluida en la tarifa, no se suma al total ni se cobra en la preinscripción."],
];

export default function SanLuis2027() {
  const initialCamp: CampKey = new URLSearchParams(window.location.search).get('camp') === 'mini' ? 'mini' : 'full';
  const [camp, setCamp] = useState<CampKey>(initialCamp);
  // An invitation link may preselect a package of this camp; anything else falls back to the default.
  const invited = new URLSearchParams(window.location.search).get('paquete');
  const [packageId, setPackageId] = useState<string>(sanLuisPackages[initialCamp].find(p => p.id === invited)?.id ?? sanLuisPackages[initialCamp][3].id);
  const select = (key: CampKey, id: string) => { setCamp(key); setPackageId(id); };
  useEffect(() => {
    const previous = document.title;
    document.title = "Training Camp San Luis · Enero 2027 | Reybaud";
    return () => { document.title = previous; };
  }, []);
  const current = sanLuisCamps[camp];
  // Copy only: while the server answer is loading, never flash the superseded 48 h wording.
  const nativeFlow = useTripNativeFlow(current.id) !== false;
  const selected = sanLuisPackages[camp].find(p => p.id === packageId);
  const offerOf = useTripAssistedOffers(current.id, sanLuisPackages[camp].map(p => p.id));
  const prices = Object.fromEntries(sanLuisPackages[camp].map(p => { const e = offerOf(p.id); return [p.id, e.status === "ready" ? e.offer.price : undefined]; }));
  const packages = sanLuisPackages[camp];
  const capacity = useSanLuisCapacity(current.id, packages.map(p => p.id));
  const selectedCap = capacity.get(packageId);
  const available = (id: string) => SAN_LUIS_INTAKE_ENABLED && places(capacity.get(id)) > 0 && prices[id] != null;
  const anyError = packages.some(p => capacity.get(p.id).status === "error");
  const soldOut = packages.every(p => capacity.get(p.id).status === "ready" && !places(capacity.get(p.id)));
  const lowest = packages.filter(p => available(p.id)).sort((a, b) => prices[a.id]! - prices[b.id]!)[0];
  const reference = packages.map(p => capacity.get(p.id)).find(c => c.status === "ready");
  const availability = !SAN_LUIS_INTAKE_ENABLED ? "Reservas pausadas" : soldOut ? current.label + " · Sin cupo" :
    lowest ? (nativeFlow ? "Reservas abiertas" : "Reservas abiertas · venta asistida") : "Consultar disponibilidad";
  return <div className="bg-background text-foreground min-h-screen">
    <header className="flex items-center justify-between max-w-6xl mx-auto px-5 py-3 md:px-8">
      <Link to="/eventos" aria-label="Volver a eventos Reybaud"><img src={logo} alt="Reybaud" className="h-12 w-28 object-contain" /></Link>
      <Button variant="ghost" asChild className="min-h-11"><Link to="/eventos"><ArrowLeft className="h-4 w-4" /> Eventos</Link></Button>
    </header>
    <div className="max-w-6xl mx-auto px-5 pb-3 md:px-8"><TripConsumerRequestControls eventId={current.id} /></div>
    <main>
      <section className="relative isolate overflow-hidden min-h-[520px] md:min-h-[570px] flex items-end">
        <img src={scenery.url} alt="Sierras de Potrero de los Funes, San Luis" className="absolute inset-0 -z-20 h-full w-full object-cover" fetchPriority="high" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-background via-background/70 to-background/10" />
        <div className="w-full max-w-6xl mx-auto px-5 py-10 md:px-8 md:py-14 space-y-6">
          <p className="text-accent text-sm font-semibold flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-accent shrink-0" /> {availability}</p>
          <div><p className="font-heading text-lg uppercase text-foreground/90 mb-2">Ciclismo Reybaud · Enero 2027</p><h1 className="text-5xl md:text-7xl font-bold leading-[1.05] max-w-3xl">Training Camp<br /><span className="text-primary">San Luis</span></h1></div>
          <p className="max-w-xl text-lg leading-relaxed">Días de ruta, montaña y ciclismo compartido.<br className="hidden sm:block" /> Elegí una semana completa o una escapada de cuatro días.</p>
          <div className="flex flex-wrap gap-4 text-sm"><span className="flex gap-2 items-center"><MapPin className="h-4 w-4 text-accent" /> San Luis, Argentina</span><span className="flex gap-2 items-center"><Bike className="h-4 w-4 text-accent" /> Dirección técnica Reybaud</span></div>
          <div className="flex flex-col sm:flex-row gap-3"><Button asChild className="min-h-12"><a href={available(packageId) ? "#inscripcion" : "#propuestas"}>{available(packageId) ? "Reservar mi lugar" : "Ver alojamientos"} <ArrowRight className="h-4 w-4" /></a></Button><Button asChild variant="outline" className="min-h-12"><a href="#propuestas">Ver las modalidades <ArrowDown className="h-4 w-4" /></a></Button></div>
          <p className="text-xs text-muted-foreground">Precios confirmados por ciclista. {nativeFlow ? "Reserva pendiente de seña con plaza reservada. Confirmación al acreditar el pago." : "Reserva pendiente de seña, con retención de plaza por 48 horas. Confirmación al acreditar el pago."}</p>
        </div>
      </section>

      <section id="propuestas" className="scroll-mt-6 max-w-6xl mx-auto px-5 py-10 md:px-8 md:py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8"><div><p className="text-accent text-sm uppercase font-semibold mb-2">Tu camp, a tu medida</p><h2 className="text-3xl md:text-4xl">Dos duraciones. La misma pasión.</h2></div><p className="text-sm text-muted-foreground max-w-sm">Precios en pesos argentinos, por ciclista. Alojamiento y servicios sujetos a confirmación final.</p></div>
        <Tabs value={camp} onValueChange={v => { const key = v as CampKey; select(key, sanLuisPackages[key][3].id); }}>
          <TabsList className="w-full sm:w-auto h-14 mb-6"><TabsTrigger value="full" className="flex-1 sm:px-8 h-12">Camp completo</TabsTrigger><TabsTrigger value="mini" className="flex-1 sm:px-8 h-12">Mini Camp</TabsTrigger></TabsList>
          {(["full", "mini"] as const).map(key => <TabsContent key={key} value={key} className="space-y-6">
            <div className="border-y border-border py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-2"><h3 className="text-2xl">{sanLuisCamps[key].dates} <span className="text-muted-foreground">2027</span></h3><div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground"><span className="flex gap-2 items-center"><CalendarDays className="h-4 w-4" />{sanLuisCamps[key].days} días · {sanLuisCamps[key].nights} noches</span><span className="flex gap-2 items-center"><Users className="h-4 w-4" />{reference?.status === "ready" ? `Máximo comercial: ${reference.commercialCap} ciclistas` : "Máximo a confirmar"}</span><span>Checkout domingo 24</span></div></div>
              {lowest && <div className="shrink-0">
                <p className="text-xs text-accent uppercase font-semibold">Desde · {lowest.label.toLowerCase().replace(" · sin", " sin")}{stageOf(offerOf(lowest.id)) ? ` · ${stageOf(offerOf(lowest.id))}` : ""}</p>
                <p className="text-3xl font-heading font-semibold"><OfferPrice entry={offerOf(lowest.id)} /> <span className="text-sm text-muted-foreground font-body">ARS / ciclista</span></p>
              </div>}
            </div>
            <p className="text-sm font-medium">Full y Mini comparten las plazas. Las dos tarifas de cabaña usan los mismos lugares.</p>
            {reference?.status === 'ready' && reference.guard && <p className="text-sm text-muted-foreground">Los cupos indicados son para reserva en línea. Por una plaza adicional en cabaña, consultá con la escuela.</p>}
            {anyError && <p role="status" className="text-sm">Falta confirmar disponibilidad. <button type="button" className="underline" onClick={() => void capacity.refresh()}>Reintentar</button></p>}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">{sanLuisPackages[key].map(p => <article key={p.id} className={`rounded-lg border p-5 flex flex-col gap-4 ${available(p.id) && packageId === p.id ? "border-primary bg-primary/5" : "border-border bg-card"}`}>
              <div className="flex items-center justify-between"><BedDouble className="h-6 w-6 text-accent" />{lowest?.id === p.id && <span className="text-xs font-semibold text-accent">Menor tarifa</span>}</div>
              <div><h4 className="text-xl leading-tight min-h-14">{p.label}</h4><p className="text-sm text-muted-foreground mt-1">{p.occupancy === 3 ? "Cabaña de 3 plazas" : `${p.occupancy} ${p.occupancy === 1 ? "persona" : "personas"} por habitación`}</p></div>
              <ul className="text-sm space-y-2 flex-1"><li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-accent" />{sanLuisCamps[key].nights} noches de alojamiento</li><li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-accent" />Desayuno incluido</li><li className="flex gap-2"><Utensils className="h-4 w-4 shrink-0 text-accent" />{p.meals ? "Almuerzo y cena incluidos" : "Sin almuerzo ni cena"}</li></ul>
              <div><p className="text-2xl font-heading font-semibold"><OfferPrice entry={offerOf(p.id)} /></p><p className="text-xs text-muted-foreground">{stageOf(offerOf(p.id)) ? `${stageOf(offerOf(p.id))} · ` : ""}ARS por ciclista · no por habitación</p></div>
              {available(p.id) ? <>
                <p className="text-sm font-semibold text-accent">{capacityLabel(capacity.get(p.id))}</p>
                <Button asChild variant={packageId === p.id ? "default" : "outline"} className="min-h-11 w-full"><a href="#inscripcion" aria-label={`Reservar mi lugar: ${p.label}`} onClick={() => select(key, p.id)}>{packageId === p.id ? <><Check className="h-4 w-4" /> Reservar mi lugar</> : "Reservar mi lugar"}</a></Button>
              </> : <Button disabled variant="outline" type="button" className="min-h-11 w-full disabled:opacity-80">
                {places(capacity.get(p.id)) ? (SAN_LUIS_INTAKE_ENABLED ? "Precio a confirmar" : "Reservas pausadas") : capacityLabel(capacity.get(p.id))}
              </Button>}
            </article>)}</div>
          </TabsContent>)}
        </Tabs>
        <div className="mt-6 space-y-2 text-sm text-muted-foreground leading-relaxed"><p>No se ofrecen habitaciones triples convencionales.</p><p>{nativeFlow ? "Tu reserva pendiente conserva sus plazas; la distribución del alojamiento se coordina con administración." : "Tu reserva pendiente retiene plazas 48 horas; administración valida la distribución antes de habilitar la transferencia."}</p><p>Todos los paquetes incluyen jersey oficial con selección de talle. Recorridos y horarios se comunicarán en el programa operativo.</p></div>
      </section>

      <section aria-label="Servicios confirmados" className="max-w-6xl mx-auto px-5 pb-10 md:px-8">
        <h2 className="text-3xl mb-5">Incluido en todos los paquetes</h2>
        <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">{sanLuisIncludedServices.map(service => <li key={service.key} className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-accent" />{service.label}</li>)}</ul>
        <p className="text-sm text-muted-foreground mt-4">Seguro de accidentes personales incluido como prestación a contratar antes del viaje. La aseguradora y la póliza 2027 todavía no están acreditadas; se informarán al contratar la cobertura.</p>
        <h3 className="text-xl mt-6 mb-3">No incluido</h3>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">{sanLuisExcludedServices.map(service => <li key={service}>{service}</li>)}</ul>
      </section>

      <section className="bg-secondary/50 border-y border-border"><div className="max-w-6xl mx-auto px-5 py-10 md:px-8 grid md:grid-cols-3 gap-8">
        <div><Mountain className="h-7 w-7 text-primary mb-3" /><h2 className="text-2xl mb-2">Entrenar en San Luis</h2><p className="text-sm text-muted-foreground leading-relaxed">Un entorno de sierras para dedicarle tiempo al ciclismo de ruta y compartir la experiencia con Reybaud.</p></div>
        <div><Bike className="h-7 w-7 text-accent mb-3" /><h3 className="text-2xl mb-2">Con dirección técnica</h3><p className="text-sm text-muted-foreground leading-relaxed">Dirección técnica Reybaud y acompañamiento en las salidas. Recorridos, horarios y organización por niveles se comunicarán cuando estén confirmados.</p></div>
        <div><Users className="h-7 w-7 text-primary mb-3" /><h3 className="text-2xl mb-2">{nativeFlow ? "Reserva directa" : "Reserva con acompañamiento"}</h3><p className="text-sm text-muted-foreground leading-relaxed">{nativeFlow ? "Reservás con tus datos y una aceptación expresa, sin firmar un documento separado. Tu plaza queda reservada al enviar y se confirma al acreditarse la seña. Tu enlace privado conserva la reserva, las cuotas y el saldo del evento." : "Reservás con tus datos y una aceptación expresa, sin firmar un documento separado. Administración valida el alojamiento y el pago de la cuenta de Viajes. Tu enlace privado conserva la reserva, las cuotas y el saldo del evento."}</p></div>
      </div></section>

      <section id="inscripcion" className="relative scroll-mt-6 max-w-6xl mx-auto px-5 py-12 md:px-8 md:py-16 grid lg:grid-cols-[1fr_1.5fr] gap-10">
        <span id="preinscripcion" className="absolute -top-6" aria-hidden="true" />
        <div><p className="text-accent text-sm uppercase font-semibold mb-2">{nativeFlow ? "Inscripción" : "Solicitud con revisión manual"}</p><h2 className="text-4xl mb-4">Reservar mi lugar</h2><p className="text-muted-foreground leading-relaxed">Contanos quiénes vienen y qué propuesta eligen. No necesitás ser alumno ni tener una cuenta en Reybaud. Si ya dejaste una preinscripción con el mismo email, la vinculamos sin borrarla.</p>{selected && <div className="mt-7"><SanLuisCommercialStatus eventId={current.id} packageId={selected.id} capacity={selectedCap} /></div>}</div>
        <TripAssistedBookingForm camp={camp} packageId={packageId} onSelectionChange={select} prices={prices} capacity={capacity} />
      </section>
      <section className="max-w-6xl mx-auto px-5 pb-10 md:px-8"><TripParticipantRecovery /></section>
      <section className="max-w-6xl mx-auto px-5 pb-14 md:px-8"><h2 className="text-3xl mb-6">Antes de sumarte</h2><Accordion type="single" collapsible>{faqs.map(([q, a], i) => [q, i === 0 && nativeFlow ? confirmFaqNoExpiry : a] as const).map(([q, a], i) => <AccordionItem key={q} value={`faq-${i}`}><AccordionTrigger className="text-left gap-4">{q}</AccordionTrigger><AccordionContent className="max-w-3xl text-muted-foreground leading-relaxed">{a}</AccordionContent></AccordionItem>)}</Accordion></section>
    </main>
    <footer className="border-t border-border max-w-6xl mx-auto px-5 py-7 md:px-8 text-xs text-muted-foreground space-y-3"><p>Reybaud · Training Camp San Luis · Enero 2027</p><p>Foto: sierras de Potrero de los Funes, ViviPotreroCommon · <a className="underline" href="https://commons.wikimedia.org/wiki/File:Vista_sierras_Potrero_de_los_Funes.jpg" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a> · <a className="underline" href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 3.0</a>. Encuadre adaptado. Imagen del destino, no de un recorrido confirmado.</p><Link className="underline" to="/politica-privacidad">Privacidad</Link></footer>
  </div>;
}
