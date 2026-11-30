import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle, Loader2, MapPin, Mountain, Route } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { CONTACT_EVENT_RECEIPT } from "@/lib/contactEvent";
import { formatPrice } from "@/lib/currency";

export interface ContactOffer {
  event_id: string; title: string; date: string; location: string; image_url: string | null;
  description: string; includes: string[]; distance_km: number; elevation_m: number;
  package_id: string; package_name: string; price: number; currency: string; can_submit: boolean; draft: boolean;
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
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const resolveIdentity = async () => {
      const request = ++sequence;
      setIdentityLoading(true); setIdentity(null); setReceived(false); setConsent(false); setComment("");
      setFirst(""); setLast(""); setEmail(""); setPhone(""); setWebsite("");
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
    setLoading(true); setOffer(null); setReceived(false); setConsent(false); setComment(""); setError("");
    supabase.rpc("get_contact_event_offer" as never, { p_event_id: eventId } as never).then(({ data, error: failure }) => {
      if (!active) return;
      setOffer(data as unknown as ContactOffer | null); setLoading(false);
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
    if (!offer?.can_submit || sending || readOnly || received || identityLoading) return;
    setSending(true); setError("");
    try {
      const { data, error: failure } = await supabase.rpc("submit_contact_event_request" as never, {
        p_event_id: eventId, p_package_id: offer.package_id, p_first_name: first, p_last_name: last,
        p_email: email, p_phone: phone, p_comment: comment, p_consent: consent, p_website: website,
      } as never);
      if (failure || !(data as { ok?: boolean } | null)?.ok) throw new Error(failure?.message ?? "No se pudo guardar la solicitud.");
      setReceived(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Intentá nuevamente."); }
    finally { setSending(false); }
  };
  if (loading) return <div className="min-h-screen grid place-items-center"><Loader2 className="animate-spin text-primary" aria-label="Cargando salida" /></div>;
  if (!offer) return <div className="min-h-screen grid place-content-center gap-4 px-6 text-center"><p>{error || "Esta salida no está disponible públicamente."}</p><Button variant="outline" onClick={onBack}>Volver</Button></div>;
  const [year, month, day] = offer.date.split("-").map(Number);
  const date = new Date(year, month - 1, day).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return <main className="min-h-screen bg-background text-foreground pb-16">
    <header className="relative min-h-80 overflow-hidden flex items-end">
      {offer.image_url && <img src={offer.image_url} alt={offer.location} className="absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-background/70" />
      <Button aria-label="Volver" variant="outline" size="icon" onClick={onBack} className="absolute top-4 left-4 z-10"><ArrowLeft className="h-4 w-4" /></Button>
      <div className="relative mx-auto max-w-4xl w-full px-6 pt-20 pb-8 space-y-3">
        {offer.draft && <p className="text-primary font-medium">Borrador · vista privada · solicitudes deshabilitadas</p>}
        <h1 className="text-3xl md:text-4xl font-bold leading-tight">{offer.title}</h1>
        <p className="text-lg">{date}</p><p className="flex items-center gap-2"><MapPin className="h-4 w-4" />{offer.location}</p>
        {offer.image_url && <p className="text-xs text-muted-foreground">Foto del destino · no representa el recorrido de la rodada</p>}
      </div>
    </header>
    <div className="max-w-4xl mx-auto px-6 py-8 space-y-8">
      <section className="space-y-4"><div className="flex flex-wrap gap-5 text-sm"><span>Ida y vuelta en el día · 1 día · 0 noches</span><span className="flex gap-2"><Route className="w-4 h-4" />{offer.distance_km} km</span><span className="flex gap-2"><Mountain className="w-4 h-4" />{offer.elevation_m} m de desnivel</span></div><p>{offer.description}</p><p className="text-muted-foreground">Horario, punto de encuentro y logística de pasajes/traslado: pendientes de confirmación.</p></section>
      <section className="space-y-4 border-t border-border pt-6"><h2 className="text-xl font-semibold">Incluidos</h2><ul className="space-y-3">{offer.includes.map(item => <li key={item} className="flex gap-3"><CheckCircle className="h-5 w-5 text-primary shrink-0" /><span>{item}</span></li>)}</ul></section>
      <section id="reserva" className="border-t border-border pt-6 space-y-4"><h2 className="text-xl font-semibold">{offer.package_name}</h2><p className="text-3xl font-semibold">{formatPrice(offer.price, offer.currency)} <span className="text-sm font-normal text-muted-foreground">por ciclista · tarifa única</span></p>
        {received ? <div role="status" className="space-y-3"><h3 className="font-semibold">Pendiente de contacto/confirmación</h3><p>{CONTACT_EVENT_RECEIPT}</p></div> : <form onSubmit={submit} className="space-y-4 max-w-xl">
          <p className="text-sm">Administración te contactará por WhatsApp. Esta solicitud no es un pago ni una confirmación final.</p>
          <div className="grid sm:grid-cols-2 gap-4"><div><Label htmlFor="contact-first">Nombre</Label><Input id="contact-first" required minLength={2} maxLength={80} value={first} readOnly={!!identity} onChange={e => setFirst(e.target.value)} /></div><div><Label htmlFor="contact-last">Apellido</Label><Input id="contact-last" required minLength={2} maxLength={80} value={last} readOnly={!!identity} onChange={e => setLast(e.target.value)} /></div></div>
          <div><Label htmlFor="contact-email">Email</Label><Input id="contact-email" type="email" required maxLength={150} value={email} readOnly={!!identity} onChange={e => setEmail(e.target.value)} /></div>
          <div><Label htmlFor="contact-phone">WhatsApp (con código de país)</Label><Input id="contact-phone" type="tel" required maxLength={30} value={phone} onChange={e => setPhone(e.target.value)} /></div>
          <div><Label htmlFor="contact-comment">Comentario (opcional)</Label><Textarea id="contact-comment" maxLength={600} value={comment} onChange={e => setComment(e.target.value)} /></div>
          <input aria-hidden="true" tabIndex={-1} className="hidden" autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
          <div className="flex gap-3 items-start"><Checkbox id="contact-consent" checked={consent} onCheckedChange={v => setConsent(v === true)} /><Label htmlFor="contact-consent" className="leading-relaxed">Autorizo a administración Reybaud a contactarme por WhatsApp y entiendo que enviar esta solicitud no significa haber pagado ni garantiza confirmación final.</Label></div>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="submit" disabled={!offer.can_submit || !consent || sending || readOnly || identityLoading}>{sending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Reservar mi lugar</Button>
        </form>}
      </section>
    </div>
  </main>;
}