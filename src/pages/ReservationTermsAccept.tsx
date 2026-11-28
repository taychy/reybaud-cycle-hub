import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";
import { TermsAcceptForm, TermsSnapshot } from "@/components/reservation/ReservationTermsPending";
import { nativeCheckoutSummarySchema } from "@/lib/tripNativeHandoff";
import TripConsumerRequestControls from "@/components/reservation/TripConsumerRequestControls";
import { isSanLuisEvent } from "@/lib/sanLuisPreRegistration";
import { sanLuisIncludedServices, sanLuisExcludedServices } from "@/lib/sanLuisConfirmedServices";
import { formatPrice } from "@/lib/currency";

type Info = { status: "pendiente" | "invalido" | "expirado" | "bloqueado"; event_title?: string; package?: string; nombre?: string; terms?: TermsSnapshot; summary?: unknown };

const literalDate = (value: string) => { const [year, month, day] = value.split('-'); return `${day}/${month}/${year}`; };

/** Enlace seguro de un solo uso para aceptar condiciones de una reserva cargada por Administración. */
export default function ReservationTermsAccept() {
  const { token = "" } = useParams();
  const [info, setInfo] = useState<Info | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setInfo(null); setDone(null);
    supabase.rpc("get_reservation_terms_by_token" as any, { p_token: token }).then(({ data, error }) => {
      if (alive) setInfo(error || !data ? { status: "invalido" } : (data as unknown as Info));
    });
    return () => { alive = false; };
  }, [token]);
  const parsedSummary = nativeCheckoutSummarySchema.safeParse(info?.summary);
  const summary = parsedSummary.success ? parsedSummary.data : null;
  const invalidSummary = info?.summary !== undefined && !summary;

  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-10">
      <div className="mx-auto max-w-xl space-y-6">
        {!info && <Loader2 className="w-6 h-6 animate-spin mx-auto" />}
        {done && (
          <div className="rounded-lg border border-primary/40 p-5 text-center space-y-2">
            <h1 className="text-xl font-semibold">¡Condiciones aceptadas!</h1>
            <p className="text-sm text-muted-foreground">Quedó registrada tu aceptación el {done}. La documentación de tu reserva está completa.</p>
            {summary && <p className="text-sm text-muted-foreground">La aceptación no acredita la seña ni confirma la plaza. No hay cobro habilitado todavía.</p>}
          </div>
        )}
        {info && !done && (info.status === "bloqueado" || invalidSummary) && <div role="status" className="border border-border rounded-lg p-5 space-y-2">
          <h1 className="text-xl font-semibold">Condiciones pendientes de validación</h1>
          <p className="text-sm text-muted-foreground">Antes de aceptar o pagar, Administración debe completar las condiciones, la identificación del prestador y el detalle del seguro. No se solicita ningún pago.</p>
        </div>}
        {info && !done && info.status !== "pendiente" && info.status !== "bloqueado" && (
          <div className="rounded-lg border border-border p-5 text-center space-y-2">
            <h1 className="text-xl font-semibold">{info.status === "expirado" ? "El enlace venció" : "Enlace no válido"}</h1>
            <p className="text-sm text-muted-foreground">Pedile a Administración un enlace nuevo para aceptar las condiciones.</p>
          </div>
        )}
        {summary && <TripConsumerRequestControls eventId={summary.event_id} />}
        {info?.status === "pendiente" && !invalidSummary && !done && info.terms && (
          <>
            <header className="space-y-1">
              <p className="text-sm text-muted-foreground">Hola{info.nombre ? ` ${info.nombre}` : ""}, para confirmar tu lugar</p>
              <h1 className="text-2xl font-semibold">{info.event_title}</h1>
              {info.package && <p className="text-sm text-muted-foreground">{info.package}</p>}
            </header>
            {summary && <section aria-label="Condiciones de inscripción y reserva" className="border-y border-border py-4 space-y-3">
              <h2 className="font-semibold">Condiciones de inscripción y reserva · versión {info.terms.version}</h2>
              <p className="text-sm">{literalDate(summary.check_in)} al {literalDate(summary.check_out)} · {summary.package}</p>
              <p className="font-semibold">{formatPrice(summary.price, summary.currency)} ARS por participante</p>
              <ul className="text-sm space-y-2">{summary.payment_plan.calculated.installments.map(i => <li key={i.numero} className="flex flex-wrap justify-between gap-2"><span>{i.descripcion} · {literalDate(i.due_date)}</span><span>{formatPrice(i.monto, summary.currency)} ARS</span></li>)}</ul>
              <div className="text-sm space-y-1"><h3 className="font-semibold">Prestador</h3><p>{summary.provider.name} · CUIT {summary.provider.tax_id}</p><p>{summary.provider.address}</p><p>{summary.provider.contact}</p></div>
              <div className="text-sm space-y-1"><h3 className="font-semibold">Seguro de accidentes personales</h3><p>{summary.insurance.insurer} · Póliza {summary.insurance.policy_number} · {summary.insurance.validity}</p><p>Constancia: {summary.insurance.proof_reference}</p><p>Cobertura: {summary.insurance.risks}</p><p>Límites: {summary.insurance.limits}</p><p>Exclusiones: {summary.insurance.exclusions}</p></div>
              {isSanLuisEvent(summary.event_id) && <div className="text-sm space-y-2"><h3 className="font-semibold">Servicios incluidos</h3><ul className="list-disc pl-5">{sanLuisIncludedServices.map(s=><li key={s.key}>{s.label}</li>)}</ul><p>Desayuno incluido. Almuerzo y cena según el paquete elegido.</p><p>No incluidos: {sanLuisExcludedServices.join(', ')}.</p></div>}
              <p className="text-xs text-muted-foreground">Aceptar no acredita la seña ni confirma el cupo. El cobro sigue cerrado hasta la habilitación administrativa y verificación financiera integral. Noche 17: solo consulta, no incluida.</p>
            </section>}
            <TermsAcceptForm inscription={!!summary} terms={info.terms} onAccept={async (version) => {
              const { data, error } = await supabase.rpc("accept_reservation_terms_by_token" as any, { p_token: token, p_version: version });
              if (error) return error.message;
              const accepted = data as { ok?: boolean; aceptado_at?: string } | null;
              if (accepted?.ok !== true || !accepted.aceptado_at) return "No se confirmó la aceptación. Podés reintentar sin realizar ningún pago.";
              setDone(new Date(accepted.aceptado_at).toLocaleString("es-AR", { dateStyle: "long", timeStyle: "short" }));
              return null;
            }} />
          </>
        )}
      </div>
    </main>
  );
}
