import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PauseCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPrice } from "@/lib/currency";
import { formatPeriodoPausa } from "@/lib/pausaProgramada";
import {
  mesPausa, pagarCuotaPath, pausaAlternativaCopy, pausaAlternativaElegible, pausaOfertaBloqueoCopy, pausaReemplazoCopy, type PausaOferta,
} from "@/lib/pausaOferta";
import PausaOfertaResumen from "@/components/student/PausaOfertaResumen";

const call = async (fn: string, args: Record<string, unknown>): Promise<PausaOferta> => {
  const { data, error } = await supabase.rpc(fn as any, args as any);
  if (error) throw new Error(error.message);
  if (!data || typeof data !== "object") throw new Error("Respuesta vacía");
  return data as unknown as PausaOferta;
};

/** Por defecto abre el pago normal de la cuota en Mis planes y pagos (mismo recorrido que el enlace personal). */
const abrirPago = (suscripcionId: string) => window.location.assign(pagarCuotaPath(suscripcionId));

/**
 * Pausa de un mes como alternativa a la baja. Solo lectura: consultar no escribe nada, y si falla o no es elegible
 * devuelve null para no entorpecer la baja.
 */
export function usePausaAlternativa(alumnoId: string | null | undefined, enabled: boolean) {
  const q = useQuery({
    queryKey: ["pausa-alternativa-baja", alumnoId],
    queryFn: () => call("get_my_pausa_alternativa_baja", { p_alumno_id: alumnoId }),
    enabled: enabled && !!alumnoId,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const oferta = !q.isError && !q.isFetching && pausaAlternativaElegible(q.data) ? q.data : null;
  return { oferta, refetch: q.refetch };
}

const textos = (o: PausaOferta) => {
  const importe = formatPrice(Number(o.precio), o.moneda || "ARS");
  return { importe, mes: mesPausa(o.periodo_inicio!), periodo: formatPeriodoPausa(o.periodo_inicio!, o.periodo_fin!) };
};

/** Aviso corto con «Pausar un mes». No hace nada hasta que el alumno lo toca. */
export function PausaAlternativaAviso({ oferta, onPausar }: { oferta: PausaOferta; onPausar: () => void }) {
  const { mes, importe } = textos(oferta);
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
      <p className="text-sm text-foreground flex gap-2 items-start">
        <PauseCircle className="w-4 h-4 text-primary mt-0.5 shrink-0" />
        <span>{pausaAlternativaCopy(mes, importe)}</span>
      </p>
      <Button type="button" variant="outline" size="sm" className="w-full h-10" onClick={onPausar}>Pausar un mes</Button>
    </div>
  );
}

interface PanelProps {
  alumnoId: string;
  oferta: PausaOferta;
  onBack: () => void;
  backLabel?: string;
  onAccepted?: (suscripcionId: string) => void;
}

/** Condiciones y aceptación explícita. Volver atrás o cerrar no escribe nada; la baja no se registra ni se toca. */
export function PausaAlternativaPanel({ alumnoId, oferta, onBack, backLabel = "Atrás", onAccepted = abrirPago }: PanelProps) {
  const [accepting, setAccepting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inflight = useRef(false);
  const { mes, importe, periodo } = textos(oferta);
  const reemplaza = !!oferta.reemplaza_baja && !!oferta.baja_solicitud_id;

  const aceptar = async () => {
    if (inflight.current) return;
    inflight.current = true;
    setAccepting(true);
    setNotice(null);
    try {
      const r = await call("accept_my_pausa_alternativa_baja", {
        p_alumno_id: alumnoId, p_periodo: oferta.periodo_inicio, p_precio: oferta.precio,
        p_baja_solicitud_id: reemplaza ? oferta.baja_solicitud_id : null, p_consiente: reemplaza,
      });
      if (r.ok && r.suscripcion_id && (r.oferta_estado === "pendiente_pago")) { onAccepted(r.suscripcion_id); return; }
      setNotice(r.oferta_estado === "pagada" ? "Tu pausa de ese mes ya está paga. No se te cobra de nuevo."
        : r.oferta_estado === "en_verificacion" ? "El pago de tu pausa está en verificación. No hace falta pagar de nuevo."
        : pausaOfertaBloqueoCopy(r.bloqueo));
    } catch {
      setNotice(reemplaza ? "No pudimos registrar tu pausa. Tu baja sigue igual y no se generó ningún cobro. Probá de nuevo."
        : "No pudimos registrar tu pausa. No se generó ningún cobro. Probá de nuevo.");
    } finally {
      inflight.current = false;
      setAccepting(false);
    }
  };

  return (
    <div className="space-y-3">
      <PausaOfertaResumen periodo={periodo} importe={importe} />
      {reemplaza && (
        <p role="note" className="text-sm rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-foreground">
          {pausaReemplazoCopy(mes, importe)}
        </p>
      )}
      {notice && <p role="alert" className="text-sm rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-foreground">{notice}</p>}
      <Button variant="gold" className="w-full h-12 text-base" onClick={aceptar} disabled={accepting}>
        {accepting ? "Abriendo el pago…" : "Aceptar y pagar mi pausa"}
      </Button>
      <Button variant="ghost" className="w-full h-11 text-muted-foreground" onClick={onBack} disabled={accepting}>{backLabel}</Button>
      <p className="text-xs text-muted-foreground text-center">
        {reemplaza ? "Si no aceptás, tu baja sigue igual." : "Si no aceptás, no cambia nada y podés seguir con la baja."}
      </p>
    </div>
  );
}

/** Con una solicitud de baja en revisión: la misma alternativa, sin tocar la solicitud hasta que el alumno acepte. */
export function PausaAlternativaPendiente({ alumnoId, onAccepted }: { alumnoId: string; onAccepted?: (suscripcionId: string) => void }) {
  const { oferta } = usePausaAlternativa(alumnoId, true);
  const [open, setOpen] = useState(false);
  if (!oferta) return null;
  return (
    <>
      <PausaAlternativaAviso oferta={oferta} onPausar={() => setOpen(true)} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Pausar un mes</DialogTitle>
            <DialogDescription>Revisá las condiciones antes de aceptar.</DialogDescription>
          </DialogHeader>
          <PausaAlternativaPanel alumnoId={alumnoId} oferta={oferta} onBack={() => setOpen(false)} backLabel="Ahora no" onAccepted={onAccepted} />
        </DialogContent>
      </Dialog>
    </>
  );
}
