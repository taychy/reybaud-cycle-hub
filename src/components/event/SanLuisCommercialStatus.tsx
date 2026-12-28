import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useTripNativeFlow } from '@/hooks/useTripNativeFlow';

export default function SanLuisCommercialStatus({ eventId, packageId }: { eventId: string; packageId: string; price?: number }) {
 const [remaining, setRemaining] = useState<number | null>(null);
 const [failed, setFailed] = useState(false);
 const nativeFlow = useTripNativeFlow(eventId) !== false; // copy only: no flash of the superseded 48 h wording while loading
 useEffect(() => {
  let alive=true;
  const load=async()=>{
   const {data,error}=await supabase.rpc('get_trip_request_capacity',{p_event_id:eventId,p_package_id:packageId});
   if(!alive) return;
   const r=data as {ok?:boolean;remaining?:number}|null;
   setRemaining(!error&&r?.ok===true&&typeof r.remaining==='number'?r.remaining:null);
   setFailed(!!error||r?.ok!==true);
  };
  setRemaining(null); setFailed(false); void load();
  const timer=window.setInterval(()=>void load(),60000);
  return()=>{alive=false;window.clearInterval(timer);};
 },[eventId,packageId]);
 return <div aria-label="Capacidad y plan previsto" className="border-t border-border pt-4 space-y-3 text-sm">
  <p className="font-medium">{remaining===null ? (failed?'Disponibilidad a consultar con administración':'Consultando capacidad…') : `${remaining} plazas dentro del límite para esta modalidad`}</p>
  <p className="leading-relaxed">{nativeFlow ? 'Tu reserva pendiente conserva sus plazas, sin vencimiento automático. Se confirma al acreditarse la seña.' : 'Tu reserva pendiente retiene plazas 48h; administración valida la distribución antes de habilitar la transferencia. Se confirma al acreditarse la seña.'}</p>
  <p className="text-muted-foreground leading-relaxed">La disponibilidad de alojamiento se valida para cada reserva; no hay habitación confirmada todavía.</p>
 </div>;
}
