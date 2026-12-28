import { onlineInventory } from "@/lib/sl27Availability";
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { assistedIntakeLink, intakeAvailability, type IntakeCapacity } from '@/lib/tripAdminIntake';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Copy, Loader2 } from 'lucide-react';

interface Person { nombre: string; apellido: string | null; email: string | null; hasHistory: boolean }

/**
 * Guided start of a new enrolment on a shared-lodging trip. It writes nothing: the reservation is created only when
 * the participant accepts the conditions from the link. Administration validates, links the profile, assigns the unit
 * and registers the money afterwards, each in its existing place.
 */
export default function SharedTripIntakeGuide({ eventId, packageId, packageLabel, person }: { eventId: string; packageId: string; packageLabel: string; person: Person | null }) {
  const [copied, setCopied] = useState<'ok' | 'manual' | null>(null);
  const cap = useQuery({
    queryKey: ['trip-intake-capacity', eventId, packageId],
    enabled: !!packageId,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('get_trip_request_capacity', { p_event_id: eventId, p_package_id: packageId });
      if (error) throw error;
      return onlineInventory(eventId, packageId, data) as IntakeCapacity;
    },
  });
  const link = packageId ? assistedIntakeLink(window.location.origin, eventId, packageId) : null;
  const availability = cap.isError ? intakeAvailability(null) : cap.data ? intakeAvailability(cap.data) : null;
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); setCopied('ok'); } catch { setCopied('manual'); }
  };
  return (
    <section aria-label="Cómo iniciar la inscripción" className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
      <p className="font-semibold">Nueva inscripción con enlace</p>
      <p className="text-xs text-muted-foreground">Este viaje comparte alojamiento entre Camp completo y Mini Camp. Administración no crea la reserva en nombre de la persona: se crea cuando el participante elige el paquete y acepta las condiciones. Recién ahí ocupa una plaza.</p>
      {person && (
        <p className="text-xs">
          <span className="font-medium">{person.nombre} {person.apellido || ''}</span>{person.email ? ` · ${person.email}` : ''}
          {person.hasHistory && <span className="block text-muted-foreground">Su reserva anterior está cancelada y queda como historial: no se reactiva. La inscripción nueva es una reserva distinta, con condiciones aceptadas de nuevo.</span>}
        </p>
      )}
      {!packageId ? <p role="status" className="text-xs">Elegí primero el paquete.</p> : (
        <div className="space-y-2">
          {cap.isLoading && <p className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Consultando disponibilidad…</p>}
          {availability && <p role={availability.canInvite ? 'status' : 'alert'} className={`text-xs ${availability.canInvite ? '' : 'text-destructive'}`}>{availability.text}</p>}
          {cap.isError && <Button size="sm" variant="outline" onClick={() => void cap.refetch()}>Reintentar</Button>}
          {!link && <p className="text-xs">Este viaje no tiene una página de inscripción con enlace. Compartí la página pública del evento.</p>}
          {link && availability?.canInvite && (
            <>
              <Button size="sm" className="w-full" onClick={() => void copy()}><Copy className="mr-1.5 h-3.5 w-3.5" />Copiar enlace de inscripción · {packageLabel}</Button>
              {copied === 'ok' && <p role="status" className="text-xs">Enlace copiado. Entregalo vos en privado: no se envió ningún mensaje.</p>}
              {copied === 'manual' && <Input readOnly aria-label="Enlace de inscripción" value={link} onFocus={e => e.currentTarget.select()} className="h-8 text-xs" />}
            </>
          )}
        </div>
      )}
      <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
        <li>El participante abre el enlace, confirma el paquete y acepta las condiciones. La plaza no queda retenida antes de ese paso.</li>
        <li>En «Enlaces privados e historial de inscripción» validá la reserva y vinculala a su ficha existente cotejando el documento.</li>
        <li>En Alojamiento asignale la unidad. Si el proveedor todavía no la confirmó, sigue siendo provisional.</li>
        <li>En la ficha de la reserva usá «Registrar pago»: moneda (por ejemplo USD), fecha y cotización. Se imputa a la seña y las cuotas con las reglas de siempre y recalcula el saldo.</li>
      </ol>
      <p className="text-xs text-muted-foreground">El dinero recibido antes de que exista la reserva no se puede registrar todavía: guardá el comprobante y cargalo en el paso 4, una sola vez.</p>
    </section>
  );
}
