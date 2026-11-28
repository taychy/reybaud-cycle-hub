import {useEffect,useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {formatPrice} from '@/lib/currency';
import {z} from 'zod';
const contextSchema=z.object({can_pay:z.literal(false),payment_enabled:z.literal(false),currency:z.string(),due_now:z.number().nonnegative(),blocker:z.string()});
export default function TripNativePaymentStatus({reservationId,accessToken}:{reservationId:string;accessToken?:string}) {
 const [state,setState]=useState<z.infer<typeof contextSchema>|null>(null);const [error,setError]=useState(false);
 useEffect(()=>{let active=true;setState(null);setError(false);supabase.rpc('get_trip_native_payment_context' as any,{p_reservation_id:reservationId,p_access_token:accessToken??null}).then(({data,error:e})=>{if(!active)return;const parsed=contextSchema.safeParse(data);if(e||!parsed.success){setError(true);return;}setState(parsed.data);});return()=>{active=false;};},[reservationId,accessToken]);
 return <section aria-label="Estado del pago" className="border-t border-border pt-3 space-y-2">{state?<><p className="text-sm font-medium">Importe exigible según el plan: {formatPrice(state.due_now,state.currency)}</p><p role="status" className="text-sm text-muted-foreground">{state.blocker} No transfieras ni envíes comprobantes todavía.</p></>:<p role="status" className="text-sm text-muted-foreground">{error?'No se pudo verificar el importe. No se solicita ningún pago.':'Verificando el plan de pagos…'}</p>}</section>;
}
