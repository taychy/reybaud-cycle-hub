import { useEffect, useRef, useState } from 'react';
import { useTripNativeFlow } from '@/hooks/useTripNativeFlow';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Pencil, ChevronDown } from 'lucide-react';
import { useTripBookingIdentity, type TripBookingIdentity } from '@/hooks/useTripBookingIdentity';
import { capacityLabel, places, type SanLuisCapacity } from "@/hooks/useSanLuisCapacity";
import { SAN_LUIS_INTAKE_ENABLED, sanLuisCamps, sanLuisPackages, type CampKey } from '@/lib/sanLuisPreRegistration';
import { assistedOfferSchema, assistedPersonSchema, assistedReceiptSchema, assistedRpc, assistedStageLabel, assistedTermsToken, newAssistedAccess, readAssistedAccess, type AssistedOffer, type AssistedReceipt, type AssistedPerson } from '@/lib/tripAssistedSale';
import { formatPrice } from '@/lib/currency';
import TripAssistedReceipt from './TripAssistedReceipt';
import { trackTripCheckoutStart, trackTripPurchases, trackTripReservationCreated } from '@/lib/tripAdTracking';

/** `prices`: current server prices by package, for the selector labels only. */
type Props={capacity:SanLuisCapacity;camp:CampKey;packageId:string;onSelectionChange:(camp:CampKey,id:string)=>void;prices?:Record<string,number|undefined>};
export default function TripAssistedBookingForm({capacity,camp,packageId,onSelectionChange,prices}:Props) {
  const session = useTripBookingIdentity();
  return <BookingForm key={`${session.revision}:${session.isImpersonating}:${session.identity?.id ?? 'public'}`} capacity={capacity} camp={camp} packageId={packageId} onSelectionChange={onSelectionChange} prices={prices} identity={session.identity} identityLoading={session.loading} identityError={session.error} />;
}

function BookingForm({capacity,camp,packageId,onSelectionChange,prices,identity,identityLoading,identityError}:Props&{identity:TripBookingIdentity|null;identityLoading:boolean;identityError:string}) {
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [editing,setEditing]=useState(false);
  const [choosing,setChoosing]=useState(false);
  const [count,setCount]=useState(1);
  const [loaded,setOffer]=useState<AssistedOffer|null>(null);const [receipt,setReceipt]=useState<AssistedReceipt|null>(null);
  const [people,setPeople]=useState<AssistedPerson[]>([{firstName:identity?.firstName??'',lastName:identity?.lastName??'',email:identity?.email??''}]);const [contact,setContact]=useState({email:identity?.email??'',phone:identity?.phone??'',comment:'',website:''});const [accepted,setAccepted]=useState(false);const [extra,setExtra]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const access=useRef<ReturnType<typeof newAssistedAccess>|null>(readAssistedAccess(window.location.search,window.location.hash));const locked=useRef(false);
  const nativeFlow=useTripNativeFlow(sanLuisCamps[camp].id)!==false; // copy only
  const selected = sanLuisPackages[camp].find(p=>p.id===packageId);
  const cap = capacity.get(packageId);
  const limit = Math.min(6, places(cap));
  const fits = count > 0 && count <= limit && Number.isInteger(count);
  const exhausted = cap.status === 'ready' && cap.remaining === 0;
  const changing = choosing || exhausted || cap.status === 'error';
  const selectable = (id:string) => SAN_LUIS_INTAKE_ENABLED && places(capacity.get(id)) > 0 && (!prices || prices[id]!=null);
  const [tick,setTick]=useState(0);const [priceNotice,setPriceNotice]=useState('');const seen=useRef<{key:string;id?:string;price:number}|null>(null);
  // Reject a stale offer even during the render immediately after switching camps.
  const offer = seen.current?.key === camp+':'+packageId ? loaded : null;
  const bookable = !!selected && selectable(packageId) && fits && !!offer && (!prices || prices[packageId] === offer.price);
  useEffect(() => { if (!bookable) setAccepted(false); }, [bookable]);
  // The amount always comes from the server offer (active price stage); no fixed or fallback price.
  const unit=offer?.price??null;const total=unit===null?0:unit*count;const stage=assistedStageLabel(offer?.stage_nombre);
  useEffect(()=>{let alive=true;const key=`${camp}:${packageId}`;const silent=seen.current?.key===key; // silent = re-read of the same selection
    if(!silent){seen.current=null;setOffer(null);setAccepted(false);setError('');setPriceNotice('');}
    void assistedRpc('get_trip_assisted_offer',{p_event_id:sanLuisCamps[camp].id,p_package_id:packageId}).then(data=>{if(!alive)return;const parsed=assistedOfferSchema.safeParse(data);
      if(!parsed.success){seen.current=null;setOffer(null);setAccepted(false);setError('Las reservas están temporalmente cerradas. No se guardaron datos ni se solicitó dinero.');return;}
      const prev=seen.current;if(prev&&(prev.id!==parsed.data.offer_id||prev.price!==parsed.data.price)){setAccepted(false);setPriceNotice('El precio vigente se actualizó. Revisá el nuevo importe y volvé a aceptar las condiciones para continuar.');}
      seen.current={key,id:parsed.data.offer_id,price:parsed.data.price};setOffer(parsed.data);
    }).catch(e=>{if(alive){seen.current=null;setOffer(null);setAccepted(false);setError(e.message);}});return()=>{alive=false;};},[camp,packageId,tick]);
  // A stage edited in administration reaches an open form without reloading.
  useEffect(()=>{const timer=window.setInterval(()=>setTick(n=>n+1),60000);return()=>window.clearInterval(timer);},[]);
  const refresh=async()=>{if(!access.current||locked.current)return;locked.current=true;setBusy(true);setError('');try{setReceipt(assistedReceiptSchema.parse(await assistedRpc('get_trip_assisted_booking',{p_booking_id:access.current.id,p_secret:access.current.secret})));}catch(e){setError(e instanceof Error?e.message:'No pudimos consultar la reserva');}finally{locked.current=false;setBusy(false);}};
  useEffect(()=>{if(access.current)void refresh();},[]);
  // Compra: solo la que el servidor registró al acreditarse la seña.
  useEffect(()=>{if(receipt&&access.current&&receipt.reservations.some(r=>r.paid>0))void trackTripPurchases(access.current.id,access.current.secret);},[receipt]);
  const update=(index:number,key:keyof AssistedPerson,value:string)=>setPeople(current=>current.map((p,i)=>i===index?{...p,[key]:value}:p));
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(locked.current||!bookable||!offer||!accepted||identityLoading||people.length<count)return;locked.current=true;setBusy(true);setError('');let sent=false;try{
    if(contact.website)throw new Error('No pudimos validar el formulario');
    const attendees=people.slice(0,count).map((p,i)=>{const parsed=assistedPersonSchema.safeParse({...p,email:i===0?contact.email:p.email});if(!parsed.success)throw new Error(`Revisá el nombre, apellido y email ${i===0?'del titular':`de la persona ${i+1}`}.`);return parsed.data;});
    if(new Set(attendees.map(p=>p.email.toLowerCase())).size!==attendees.length)throw new Error('Cada participante necesita un email individual diferente.');
    if(!/^[+\d\s().-]+$/.test(contact.phone)||contact.phone.replace(/\D/g,'').length<8)throw new Error('Revisá el teléfono de contacto.');
    if (cap.status === 'ready' && cap.guard) {
      const fresh = await capacity.refresh();
      if (!mounted.current || !fresh || places(fresh[packageId]) < count) throw new Error('El cupo cambió. Revisá la disponibilidad y elegí nuevamente.');
    }
    if(!access.current)access.current=newAssistedAccess();
    sent=true; // only a server rejection re-reads the current offer
    const raw=await assistedRpc('submit_trip_assisted_booking',{p_booking_id:access.current.id,p_secret:access.current.secret,p_event_id:sanLuisCamps[camp].id,p_package_id:packageId,p_attendees:attendees,p_email:contact.email,p_phone:contact.phone,p_terms_version:assistedTermsToken(offer),p_accept:true,p_extra_night:camp==='full'&&extra,p_comment:contact.comment});const result=assistedReceiptSchema.parse(raw);
    // Medición antes de sumar el enlace privado a la dirección.
    void trackTripReservationCreated({modality:camp,eventId:sanLuisCamps[camp].id,bookingId:access.current.id,secret:access.current.secret,people:count,duplicate:(raw as {duplicate?:unknown}|null)?.duplicate===true});
    if(!mounted.current)return;
    void capacity.refresh();
    const url=new URL(window.location.href);url.searchParams.set('reserva',access.current.id);url.searchParams.set('camp',camp);url.hash=access.current.secret;window.history.replaceState(null,'',url);setReceipt(result);
  }catch(e){setError(e instanceof Error?e.message:'No pudimos crear la reserva. Tus datos siguen cargados.');if(sent&&mounted.current){setTick(n=>n+1);void capacity.refresh();}}finally{locked.current=false;setBusy(false);}};
  if(receipt)return <div className="space-y-3"><TripAssistedReceipt receipt={receipt} onRefresh={()=>void refresh()} privateLink={window.location.href} allowPay payAuth={access.current?{booking_id:access.current.id,secret:access.current.secret}:undefined}/>{error&&<p role="alert" className="text-destructive">{error}</p>}</div>;
  return <form onSubmit={submit} onFocusCapture={()=>trackTripCheckoutStart(camp,sanLuisCamps[camp].id)} className="space-y-6" aria-label="Reserva pendiente de seña"><fieldset disabled={busy} className="space-y-6">
    <div className="border-b border-border pb-4 space-y-2">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{sanLuisCamps[camp].label} · {sanLuisCamps[camp].dates} de 2027</p><p className="text-sm">{selected?.label} · {sanLuisCamps[camp].nights} noches</p></div>{!exhausted && cap.status !== "error" && <Button type="button" variant="ghost" onClick={()=>setChoosing(v=>!v)} aria-expanded={changing} aria-controls="tsa-selection"><Pencil className="h-4 w-4"/>Cambiar</Button>}</div>
      {exhausted && <p role="status" className="text-sm font-semibold">Sin cupo en {selected?.label}. Elegí otro alojamiento o cambiá de camp.</p>}
      {cap.status === 'error' && <p role="status" className="text-sm">No pudimos comprobar el cupo. <button type="button" className="underline" onClick={()=>void capacity.refresh()}>Volver a consultar</button></p>}
      {changing&&<div id="tsa-selection" className="grid sm:grid-cols-2 gap-4 pt-3"><div className="space-y-2"><Label htmlFor="tsa-camp">Camp *</Label><select id="tsa-camp" className="w-full min-h-12 rounded-md border border-input bg-background px-3 text-sm" value={camp} onChange={e=>{const key=e.target.value as CampKey;setAccepted(false);setChoosing(true);setExtra(false);onSelectionChange(key,sanLuisPackages[key][3].id);}}><option value="full">Camp completo · 18–24 enero</option><option value="mini">Mini Camp · 21–24 enero</option></select></div><div className="space-y-2"><Label htmlFor="tsa-package">Alojamiento *</Label><select id="tsa-package" className="w-full min-h-12 rounded-md border border-input bg-background px-3 text-sm" value={selectable(packageId) ? packageId : ''} onChange={e=>{if(selectable(e.target.value)){setAccepted(false);setChoosing(true);onSelectionChange(camp,e.target.value);}}}>
        {!selectable(packageId) && <option disabled value="">Elegí alojamiento</option>}
        {sanLuisPackages[camp].map(p=><option key={p.id} value={p.id} disabled={!selectable(p.id)}>{p.label} · {capacityLabel(capacity.get(p.id))}{prices?.[p.id]!=null?` · ${formatPrice(prices[p.id]!,'ARS')}`:''}</option>)}</select></div></div>}
    </div>
    <fieldset className="space-y-6" disabled={!selectable(packageId)}>
    {identityLoading&&<p role="status" className="flex gap-2 items-center text-sm"><Loader2 className="h-4 w-4 animate-spin"/>Cargando tus datos…</p>}
    {identityError&&<p role="status" className="text-sm">{identityError}</p>}
    {identity&&<div className="border-l-2 border-primary pl-4 space-y-2"><p className="font-semibold break-words">Reservás como {[contactName(people[0]),contact.email,contact.phone].filter(Boolean).join(' · ')}</p><Button type="button" variant="ghost" onClick={()=>setEditing(v=>!v)} aria-expanded={editing} aria-controls="tsa-holder"><Pencil className="h-4 w-4"/>Editar datos</Button><p className="text-sm text-muted-foreground">Los cambios se usan solo para esta reserva, no modifican tu ficha.</p></div>}
    <div id="tsa-holder" className="grid sm:grid-cols-2 gap-4">
      {(!identity||editing||!identity.firstName)&&<div><Label htmlFor="tsa-name-0">Nombre *</Label><Input id="tsa-name-0" autoComplete="given-name" required value={people[0].firstName} maxLength={50} onChange={e=>update(0,'firstName',e.target.value)} className="h-12"/></div>}
      {(!identity||editing||!identity.lastName)&&<div><Label htmlFor="tsa-last-0">Apellido *</Label><Input id="tsa-last-0" autoComplete="family-name" required value={people[0].lastName} maxLength={50} onChange={e=>update(0,'lastName',e.target.value)} className="h-12"/></div>}
      {(!identity||editing||!identity.email)&&<div><Label htmlFor="tsa-email">Email de contacto *</Label><Input id="tsa-email" autoComplete="email" type="email" required maxLength={150} value={contact.email} onChange={e=>setContact({...contact,email:e.target.value})} className="h-12"/></div>}
      {(!identity||editing||!identity.phone)&&<div><Label htmlFor="tsa-phone">WhatsApp de contacto *</Label><Input id="tsa-phone" autoComplete="tel" type="tel" required maxLength={30} value={contact.phone} onChange={e=>setContact({...contact,phone:e.target.value})} className="h-12"/></div>}
    </div>
    <div className="space-y-2"><Label htmlFor="tsa-count">Cantidad de personas *</Label><select id="tsa-count" className="w-full h-12 rounded-md border border-input bg-background px-3 text-sm" value={fits ? count : ''} onChange={e=>{const n=Number(e.target.value);if(!Number.isInteger(n)||n<1||n>limit)return;setCount(n);setAccepted(false);setPeople(current=>Array.from({length:Math.max(n,current.length)},(_,i)=>current[i]??{firstName:'',lastName:'',email:''}));}}>{!fits&&<option disabled value="">Elegí cantidad</option>}{Array.from({length:limit},(_,i)=>i+1).map(n=><option key={n} value={n}>{n===1?'1 · Solo yo':n}</option>)}</select></div>
    {!fits && limit > 0 && <p role="status">El cupo cambió. Elegí hasta {limit} {limit===1?'persona':'personas'} o cambiá de alojamiento.</p>}
    {people.slice(1,count).map((p,i)=>{const index=i+1;return <fieldset key={index} className="border-t border-border pt-4 space-y-3"><legend className="font-semibold text-sm">Participante {index+1}</legend><div className="grid sm:grid-cols-2 gap-3"><div><Label htmlFor={`tsa-name-${index}`}>Nombre de la persona {index+1} *</Label><Input id={`tsa-name-${index}`} required value={p.firstName} maxLength={50} onChange={e=>update(index,'firstName',e.target.value)} className="h-12"/></div><div><Label htmlFor={`tsa-last-${index}`}>Apellido de la persona {index+1} *</Label><Input id={`tsa-last-${index}`} required value={p.lastName} maxLength={50} onChange={e=>update(index,'lastName',e.target.value)} className="h-12"/></div></div><div><Label htmlFor={`tsa-email-${index}`}>Email individual de la persona {index+1} *</Label><Input id={`tsa-email-${index}`} type="email" required value={p.email} maxLength={150} onChange={e=>update(index,'email',e.target.value)} className="h-12"/></div></fieldset>})}
    {camp==='full'&&<div className="flex gap-3"><Checkbox id="tsa-night" checked={extra} onCheckedChange={v=>setExtra(v===true)}/><Label htmlFor="tsa-night" className="leading-relaxed">Consultar noche extra del domingo 17/01. Sin precio ni cobro incluido.</Label></div>}
    <div><Label htmlFor="tsa-comment">Comentario (opcional)</Label><Textarea id="tsa-comment" maxLength={600} value={contact.comment} onChange={e=>setContact({...contact,comment:e.target.value})}/></div><div className="hidden" aria-hidden="true"><Input tabIndex={-1} value={contact.website} onChange={e=>setContact({...contact,website:e.target.value})}/></div>
    <div role="region" aria-label={nativeFlow?'Resumen de tu reserva':'Resumen de solicitud'} className="border-l-2 border-accent pl-4 space-y-2">{!fits ? <p role="status" className="text-sm">{capacityLabel(cap)}</p> : unit===null || !bookable ? <p role="status" className="text-sm">{error?'Precio no disponible por el momento. No se solicitó dinero.':'Consultando el precio vigente…'}</p>:<>{stage&&<p className="text-xs uppercase font-semibold text-accent">{stage} · precio vigente</p>}<p>{formatPrice(unit,'ARS')} ARS por persona</p><p className="font-semibold">Total {formatPrice(total,'ARS')} ARS · {count} {count===1?'persona':'personas'}</p><p>Seña 30% · {formatPrice(Math.round(total*0.3),'ARS')}</p><p className="text-sm">35% el 15/12/2026 · {formatPrice(Math.round(total*0.35),'ARS')}<br/>35% el 10/01/2027 · {formatPrice(total-Math.round(total*0.3)-Math.round(total*0.35),'ARS')}</p></>}{priceNotice&&<p role="status" className="text-sm font-semibold">{priceNotice}</p>}{bookable&&<p className="font-semibold text-accent">{nativeFlow?'Los medios de pago aparecen al enviar la reserva':'No pagás ahora'}</p>}</div>
    <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4 text-sm leading-relaxed">
      <div><h3 className="font-semibold mb-1">1. Tu reserva pendiente</h3><p>{nativeFlow?'Tu plaza queda reservada al enviar. Se confirma al acreditarse la seña; los medios de pago quedan disponibles en tu reserva.':`Retiene plazas ${offer?.validity_hours??48} horas. Administración valida la distribución antes de habilitar la transferencia. Se confirma al acreditarse la seña.`}</p></div>
      <div><h3 className="font-semibold mb-1">2. Pagos</h3><p>Seña del 30% y dos cuotas del 35%: 15/12/2026 y 10/01/2027. Al reservar, las cuotas ya vencidas se abonan junto con la seña.</p></div>
      <div><h3 className="font-semibold mb-1">3. Alojamiento</h3><p>Conservás el precio de la modalidad elegida. La distribución y habitación específica se confirman con administración según disponibilidad; tu precio por ciclista no cambia sin tu aceptación.</p></div>
      <div><h3 className="font-semibold mb-1">4. Bajas y derechos</h3><p>Podés solicitar baja o ejercer arrepentimiento desde los botones públicos de esta página, sin cuenta. Revisión y constancia, sin descuentos ni reintegros automáticos; se respetan tus derechos como consumidor.</p></div>
    </div>
    {offer&&<details className="border-y border-border py-4"><summary className="cursor-pointer font-semibold flex items-center gap-2"><ChevronDown className="h-4 w-4"/>Leer condiciones completas</summary><p className="whitespace-pre-wrap text-sm leading-relaxed mt-4">{offer.terms.text}</p><p className="text-sm text-muted-foreground mt-3">Versión {offer.terms.version}</p></details>}
    <div className="flex items-start gap-3"><Checkbox id="tsa-accept" checked={accepted} onCheckedChange={v=>setAccepted(v===true)} disabled={!bookable}/><Label htmlFor="tsa-accept" className="leading-relaxed">Leí y acepto las Condiciones de inscripción y reserva y la <Link to="/politica-privacidad" target="_blank" className="underline">política de privacidad</Link>. {count>1&&'Tengo autorización de las otras personas para esta reserva y su aceptación identificada. '}Autorizo el contacto sobre la reserva. *</Label></div>
    {error&&<p role="alert" className="text-destructive text-sm">{error}</p>}<Button type="submit" className="w-full min-h-12" disabled={!bookable||!accepted||busy||identityLoading}>{busy?<><Loader2 className="h-4 w-4 animate-spin"/>Creando reserva…</>:exhausted?'Sin cupo':'Reservar mi lugar'}</Button>
    </fieldset>
  </fieldset></form>;
}
function contactName(person: AssistedPerson) { return `${person.firstName} ${person.lastName}`.trim(); }
