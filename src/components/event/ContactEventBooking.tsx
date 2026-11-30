import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle, Loader2, MapPin, Mountain, Route } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COLONIA_CONTACT_EVENT_ID, CONTACT_PELOTON_OPTIONS, contactPelotonComment, contactReceipt } from "@/lib/contactEvent";
import { formatPrice } from "@/lib/currency";
import ColoniaLandingIntro from "./ColoniaLandingIntro";

export interface ContactOffer {
  event_id: string; title: string; date: string; location: string; image_url: string | null;
  description: string; includes: string[]; distance_km: number; elevation_m: number;
  package_id: string; package_name: string; price: number; currency: string; can_submit: boolean; draft: boolean;
  packages?: { id: string; name: string; price: number; currency: string; includes: string[]; brunch: boolean; shower: boolean }[];
  deposit?: { required: boolean; amount: number; currency: string; recipient: string; alias_ready: boolean };
  image_credit?: string; image_fallback?: string;
  hotel_gallery?: { url: string; fallback?: string; caption: string }[];
}
interface Identity { nombre: string; apellido: string | null; email: string; telefono: string | null }

export default function ContactEventBooking({ eventId, onBack, readOnly = false }: {
  eventId: string; onBack: () => void; readOnly?: boolean;
}) {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [identityLoading, setIdentityLoading] = useState(true);
  const [offer, setOffer] = useState<ContactOffer | null>(null);
  const [loading, setLoading] = useState(true);
  const [first, setFirst] = useState(identity?.nombre ?? "");
  const [last, setLast] = useState(identity?.apellido ?? "");
  const [email, setEmail] = useState(identity?.email ?? "");
  const [phone, setPhone] = useState(identity?.telefono ?? "");
  const [comment, setComment] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState(false);
  const [error, setError] = useState("");
  const [packageId, setPackageId] = useState("");
  const [peloton, setPeloton] = useState("");
  const requiresPeloton = eventId === COLONIA_CONTACT_EVENT_ID;
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const resolveIdentity = async () => {
      const request = ++sequence;
      setIdentityLoading(true); setIdentity(null); setReceived(false); setConsent(false); setComment("");
      setFirst(""); setLast(""); setEmail(""); setPhone(""); setWebsite(""); setPeloton("");
      const { data: user } = await supabase.auth.getUser();
      if (user.user && !readOnly) {
        const { data: ownId } = await supabase.rpc("current_alumno_id");
        if (ownId) {
          const { data: own } = await supabase.from("alumnos").select("nombre,apellido,email,telefono").eq("id", ownId).eq("user_id", user.user.id).maybeSingle();
          if (active && request === sequence) setIdentity(own);
        }
      }
      if (active && request === sequence) setIdentityLoading(false);
    };
    void resolveIdentity();
    const { data: subscription } = supabase.auth.onAuthStateChange(() => { window.setTimeout(() => { if (active) void resolveIdentity(); }, 0); });
    return () => { active = false; sequence++; subscription.subscription.unsubscribe(); };
  }, [eventId, readOnly]);
  useEffect(() => {
    let active = true;
    setLoading(true); setOffer(null); setReceived(false); setConsent(false); setComment(""); setError(""); setPeloton("");
    supabase.rpc("get_contact_event_offer" as never, { p_event_id: eventId } as never).then(({ data, error: failure }) => {
      if (!active) return;
      const next = data as unknown as ContactOffer | null;
      setOffer(next); setPackageId(next?.packages?.[0]?.id ?? next?.package_id ?? ""); setLoading(false);
      if (failure) setError("No pudimos cargar la salida. Intentá nuevamente.");
    });
    return () => { active = false; };
  }, [eventId]);
  useEffect(() => {
    setFirst(identity?.nombre ?? ""); setLast(identity?.apellido ?? "");
    setEmail(identity?.email ?? ""); setPhone(identity?.telefono ?? "");
    setReceived(false); setConsent(false); setComment("");
  }, [identity?.nombre, identity?.apellido, identity?.email, identity?.telefono]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offer?.can_submit || !consent || !packageId || sending || readOnly || received || identityLoading) return;
    if (requiresPeloton && !CONTACT_PELOTON_OPTIONS.some(o => o.id === peloton)) {
      setError("Elegí en qué pelotón pedaleás."); return;
    }
    setSending(true); setError("");
    try {
      const { data, error: failure } = await supabase.rpc("submit_contact_event_request" as never, {
        p_event_id: eventId, p_package_id: packageId, p_first_name: first, p_last_name: last,
        p_email: email, p_phone: phone, p_comment: requiresPeloton ? contactPelotonComment(peloton, comment) : comment, p_consent: consent, p_website: website,
      } as never);
      if (failure || !(data as { ok?: boolean } | null)?.ok) throw new Error(failure?.message ?? "No se pudo guardar la solicitud.");
      setReceived(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Intentá nuevamente."); }
    finally { setSending(false); }
  };
  if (loading) return <div className="min-h-screen grid place-items-center"><Loader2 className="animate-spin text-primary" aria-label="Cargando salida" /></div>;
  if (!offer) return <div className="min-h-screen grid place-content-center gap-4 px-6 text-center"><p>{error || "Esta salida no está disponible públicamente."}</p><Button variant="outline" onClick={onBack}>Volver</Button></div>;
  const packages = offer.packages ?? [{ id: offer.package_id, name: offer.package_name, price: offer.price, currency: offer.currency, includes: [], brunch: false, shower: false }];
  const selectedPackage = packages.find(p => p.id === packageId) ?? packages[0];
  const externalDeposit = offer.deposit?.required === true;
  const [year, month, day] = offer.date.split("-").map(Number);
  const date = new Date(year, month - 1, day).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return <main className="min-h-screen bg-background text-foreground pb-16">
    {requiresPeloton ? <ColoniaLandingIntro onBack={onBack} draft={offer.draft} packages={packages} imageCredit={offer.image_credit} image={offer.image_url && <ContactOfficialImage src={offer.image_url} fallback={offer.image_fallback} alt="Ciclismo Tour Uruguay · imagen ilustrativa eSport" className="absolute inset-0 h-full w-full object-cover" />} /> : <header className="relative min-h-80 overflow-hidden flex items-end">
      {offer.image_url && <ContactOfficialImage src={offer.image_url} fallback={offer.image_fallback} alt="Ciclismo Tour Uruguay · imagen ilustrativa eSport" className="absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-background/60" />
      <Button aria-label="Volver" variant="outline" size="icon" onClick={onBack} className="absolute top-4 left-4 z-10"><ArrowLeft className="h-4 w-4" /></Button>
      <div className="relative mx-auto max-w-4xl w-full px-6 pt-20 pb-8 space-y-3">
        {offer.draft && <p className="text-primary font-medium">Borrador · vista privada · solicitudes deshabilitadas</p>}
        <h1 className="text-3xl md:text-4xl font-bold leading-tight">{offer.title}</h1>
        <p className="text-lg">{date}</p><p className="flex items-center gap-2"><MapPin className="h-4 w-4" />{offer.location}</p>
        {offer.image_url && <p className="text-xs">{offer.image_credit || "Imagen ilustrativa de Tour Uruguay · eSport; no corresponde necesariamente a la edición de Colonia"}</p>}
      </div>
    </header>}
    <div className={requiresPeloton ? "max-w-6xl mx-auto px-6 md:px-10 pb-12 space-y-10" : "max-w-4xl mx-auto px-6 py-8 space-y-8"}>
      {!requiresPeloton && <><section className="space-y-4"><div className="flex flex-wrap gap-5 text-sm"><span>Ida y vuelta en el día · 1 día · 0 noches</span><span className="flex gap-2"><Route className="w-4 h-4" />{offer.distance_km} km</span><span className="flex gap-2"><Mountain className="w-4 h-4" />{offer.elevation_m} m de desnivel</span></div><p>{offer.description}</p><p className="text-muted-foreground">Horario, punto de encuentro y logística de pasajes/traslado: pendientes de confirmación.</p></section>
      <section className="space-y-4 border-t border-border pt-6"><h2 className="text-xl font-semibold">Incluidos</h2><ul className="space-y-3">{offer.includes.map(item => <li key={item} className="flex gap-3"><CheckCircle className="h-5 w-5 text-primary shrink-0" /><span>{item}</span></li>)}</ul></section>
      <section className="border-t border-border pt-6 space-y-4"><h2 className="text-xl font-semibold">Modalidades</h2><div className="grid gap-4 md:grid-cols-3">{packages.map(p => <article key={p.id} className="border border-border rounded-lg p-4 space-y-3"><h3 className="font-semibold">{p.name}</h3><p className="text-2xl font-semibold">{formatPrice(p.price,p.currency)}</p><p className="text-sm text-muted-foreground">Por ciclista</p><ul className="text-sm space-y-2">{p.includes.map(i => <li key={i}>{i}</li>)}</ul></article>)}</div></section>
      </>}

      {!requiresPeloton && !!offer.hotel_gallery?.length && <section className="space-y-4"><h2 className="text-xl font-semibold">Hotel Costa Colonia</h2><p className="text-sm">Solo la modalidad con ducha incluye uso compartido de habitación para ducha/cambio de ropa. Brunch donde corresponde. No incluye estadía, spa, piscina ni otros amenities.</p><div className="grid sm:grid-cols-2 gap-4">{offer.hotel_gallery.map(img => <figure key={img.url}><ContactOfficialImage src={img.url} fallback={img.fallback} alt={img.caption} className="aspect-[4/3] w-full object-cover rounded-lg" /><figcaption className="text-xs text-muted-foreground mt-2">{img.caption} · fotografía oficial ilustrativa; no garantiza una habitación específica.</figcaption></figure>)}</div></section>}
      <section id="reserva" className="border-t border-border pt-6 space-y-4"><h2 className={requiresPeloton ? "text-3xl md:text-4xl" : "text-xl font-semibold"}>{requiresPeloton && !externalDeposit ? "Consultá disponibilidad" : requiresPeloton ? "Solicitá tu lugar" : "Solicitar mi lugar"}</h2>
        <Label htmlFor="contact-package">Modalidad</Label><Select value={packageId} disabled={received || sending} onValueChange={value => { setPackageId(value); setConsent(false); }}><SelectTrigger id="contact-package"><SelectValue /></SelectTrigger><SelectContent>{packages.map(p => <SelectItem key={p.id} value={p.id}>{p.name} · {formatPrice(p.price,p.currency)}</SelectItem>)}</SelectContent></Select>
        <p className="text-3xl font-semibold">{formatPrice(selectedPackage.price,selectedPackage.currency)} <span className="text-sm font-normal text-muted-foreground">total por ciclista</span></p>
        {externalDeposit && <div className="space-y-2 text-sm"><p>Seña {formatPrice(offer.deposit?.amount ?? 0,offer.deposit?.currency ?? "USD")} para confirmar · destinatario: {offer.deposit?.recipient}.</p><p>Saldo de la modalidad tras verificar la seña: {formatPrice(selectedPackage.price - (offer.deposit?.amount ?? 0),selectedPackage.currency)}. Sin deuda automática ni cobros en esta página.</p><p className="text-muted-foreground">Datos de transferencia a informar por WhatsApp. No transfieras hasta recibirlos de administración.</p></div>}
        {received ? <div role="status" className="space-y-3"><h3 className="font-semibold">{requiresPeloton && !externalDeposit ? "¡Recibimos tu consulta!" : externalDeposit ? "Pendiente contacto/seña" : "Pendiente de contacto"}</h3><p>{requiresPeloton && !externalDeposit ? "No pagás ahora. Recibimos tus datos y te contactamos por WhatsApp para confirmar disponibilidad y coordinar el pago. Tu lugar no queda reservado hasta nuestra confirmación." : contactReceipt(externalDeposit)}</p></div> : <form onSubmit={submit} className="space-y-4 max-w-xl">
          <p className="text-sm">{externalDeposit ? "Administración te contactará por WhatsApp. Solicitud ≠ reserva confirmada: solo se confirma después de la verificación manual de la seña recibida por el destinatario externo." : requiresPeloton ? "No pagás ahora. Recibimos tus datos y te contactamos por WhatsApp para confirmar disponibilidad y coordinar el pago. Tu lugar no queda reservado hasta nuestra confirmación." : "Dejá tus datos y administración te contactará por WhatsApp. Enviar la solicitud no garantiza la confirmación final."}</p>
          {requiresPeloton && <div className="space-y-2"><Label htmlFor="contact-peloton">¿En qué pelotón pedaleás?</Label><Select required value={peloton} onValueChange={setPeloton} disabled={sending}><SelectTrigger id="contact-peloton" aria-required="true"><SelectValue placeholder="Elegí tu pelotón" /></SelectTrigger><SelectContent>{CONTACT_PELOTON_OPTIONS.map(o => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}</SelectContent></Select><p className="text-sm text-muted-foreground">Elegí tu ritmo habitual. Si no sabés cuál te corresponde, seleccioná «No sé mi pelotón» y te ayudamos por WhatsApp.</p></div>}
          <div className="grid sm:grid-cols-2 gap-4"><div><Label htmlFor="contact-first">Nombre</Label><Input id="contact-first" required minLength={2} maxLength={80} value={first} readOnly={!!identity} onChange={e => setFirst(e.target.value)} /></div><div><Label htmlFor="contact-last">Apellido</Label><Input id="contact-last" required minLength={2} maxLength={80} value={last} readOnly={!!identity} onChange={e => setLast(e.target.value)} /></div></div>
          <div><Label htmlFor="contact-email">Email</Label><Input id="contact-email" type="email" required maxLength={150} value={email} readOnly={!!identity} onChange={e => setEmail(e.target.value)} /></div>
          <div><Label htmlFor="contact-phone">WhatsApp (con código de país)</Label><Input id="contact-phone" type="tel" required maxLength={30} value={phone} onChange={e => setPhone(e.target.value)} /></div>
          <div><Label htmlFor="contact-comment">Comentario (opcional)</Label><Textarea id="contact-comment" maxLength={requiresPeloton ? 570 : 600} value={comment} onChange={e => setComment(e.target.value)} /></div>
          <input aria-hidden="true" tabIndex={-1} className="hidden" autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
          <div className="flex gap-3 items-start"><Checkbox id="contact-consent" checked={consent} onCheckedChange={v => setConsent(v === true)} /><Label htmlFor="contact-consent" className="leading-relaxed">{externalDeposit ? "Autorizo el contacto por WhatsApp, acepto la modalidad elegida y entiendo que mi solicitud no confirma el lugar: requiere verificar manualmente la seña externa, sin cobro en esta página." : requiresPeloton ? "Autorizo a Ciclismo Reybaud a contactarme por WhatsApp para gestionar mi solicitud. Entiendo que enviar el formulario todavía no confirma mi lugar." : "Autorizo el contacto por WhatsApp, acepto la modalidad elegida y entiendo que mi solicitud no confirma el lugar."}</Label></div>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {requiresPeloton && !externalDeposit && <p className="text-sm text-muted-foreground">No necesitás realizar ningún pago en este paso.</p>}
          <Button type="submit" className="h-auto py-3 whitespace-normal text-left" disabled={!offer.can_submit || !consent || sending || readOnly || identityLoading}>{sending && <Loader2 className="h-4 w-4 animate-spin mr-2 shrink-0" />}{externalDeposit ? "Solicitar mi lugar · seña USD20 para confirmar, datos de transferencia a informar por WhatsApp" : requiresPeloton ? "Enviar consulta" : "Solicitar mi lugar"}</Button>
        </form>}
      </section>
      {requiresPeloton && !!offer.hotel_gallery?.length && <section className="space-y-4"><h2 className="text-xl font-semibold">Hotel Costa Colonia</h2><p className="text-sm">Solo la modalidad con ducha incluye uso compartido de habitación para ducha/cambio de ropa. Brunch donde corresponde. No incluye estadía, spa, piscina ni otros amenities.</p><div className="grid sm:grid-cols-2 gap-4">{offer.hotel_gallery.map(img => <figure key={img.url}><ContactOfficialImage src={img.url} fallback={img.fallback} alt={img.caption} className="aspect-[4/3] w-full object-cover rounded-lg" /><figcaption className="text-xs text-muted-foreground mt-2">{img.caption} · fotografía oficial ilustrativa; no garantiza una habitación específica.</figcaption></figure>)}</div></section>}
    </div>
  </main>;
}

function ContactOfficialImage({src,fallback,alt,className}: {src:string;fallback?:string;alt:string;className:string}) {
  const [url,setUrl] = useState(src);
  const [failed,setFailed] = useState(false);
  return failed ? <div className={`${className} bg-muted flex items-center justify-center p-4 text-muted-foreground text-sm`}>Fotografía no disponible · {alt}</div>
    : <img src={url} alt={alt} className={className} onError={() => { if(fallback && url!==fallback) setUrl(fallback); else setFailed(true); }} />;
}