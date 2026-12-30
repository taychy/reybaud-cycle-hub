import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, PauseCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { formatPrice } from "@/lib/currency";
import { formatPeriodoPausa } from "@/lib/pausaProgramada";
import { INSTITUTIONAL_WHATSAPP_URL } from "@/lib/portalPagos";
import { isPausaOfertaToken, pagarCuotaPath, pausaOfertaBloqueoCopy, type PausaOferta } from "@/lib/pausaOferta";
import logo from "@/assets/logo.png";

const CONDICIONES = [
  "Durante ese mes no tomás clases.",
  "Conservás tu lugar y tus grupos para la vuelta.",
  "Tu plan y tus pagos de este mes no cambian.",
  "Pagás solo esta cuota, sin débito automático.",
];

const call = async (fn: string, args: Record<string, unknown>): Promise<PausaOferta> => {
  const { data, error } = await supabase.rpc(fn as any, args as any);
  if (error) throw new Error(error.message);
  if (!data || typeof data !== "object") throw new Error("Respuesta vacía");
  return data as unknown as PausaOferta;
};

const Box = ({ tone = "muted", children }: { tone?: "muted" | "ok" | "warn"; children: React.ReactNode }) => (
  <div className={`rounded-xl border p-4 text-sm text-foreground space-y-3 ${tone === "ok" ? "border-emerald-500/30 bg-emerald-500/10" : tone === "warn" ? "border-amber-500/30 bg-amber-500/10" : "border-border bg-card/60"}`}>
    {children}
  </div>
);

const Escribir = () => (
  <Button asChild variant="outline" className="w-full h-11">
    <a href={INSTITUTIONAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Escribir a la escuela</a>
  </Button>
);

/** Oferta personal de pausa del próximo mes. Abrirla no cambia nada: solo «Aceptar y pagar mi pausa» genera la cuota. */
const StudentPausaOferta = () => {
  const navigate = useNavigate();
  const { token } = useParams();
  const { isImpersonating } = useImpersonation();
  const valid = isPausaOfertaToken(token);
  const [accepting, setAccepting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inflight = useRef(false);

  const q = useQuery({
    queryKey: ["pausa-oferta", token],
    queryFn: () => call("get_my_pausa_oferta", { p_token: token }),
    enabled: valid,
    staleTime: 0,
    retry: false,
  });
  const o = q.data;
  const estado = !valid ? "no_disponible" : o?.oferta_estado;
  const periodo = o?.periodo_inicio && o.periodo_fin ? formatPeriodoPausa(o.periodo_inicio, o.periodo_fin) : "";
  const importe = o?.precio != null ? formatPrice(Number(o.precio), o.moneda || "ARS") : "";
  const puedeAceptar = (estado === "disponible" || estado === "pendiente_pago") && !q.isFetching && !q.isError;

  const aceptar = async () => {
    if (!o || !puedeAceptar || isImpersonating || inflight.current) return;
    inflight.current = true;
    setAccepting(true);
    setNotice(null);
    try {
      const r = await call("accept_my_pausa_oferta", { p_token: token, p_periodo: o.periodo_inicio, p_precio: o.precio });
      if (r.ok && r.oferta_estado === "pendiente_pago" && r.suscripcion_id) {
        navigate(pagarCuotaPath(r.suscripcion_id));
        return;
      }
      if (!r.ok && r.bloqueo) setNotice(pausaOfertaBloqueoCopy(r.bloqueo));
      await q.refetch();
    } catch {
      setNotice("No pudimos registrar tu aceptación. No se generó ningún cobro. Probá de nuevo.");
    } finally {
      inflight.current = false;
      setAccepting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <ImpersonationBanner />
      <header className={`flex items-center gap-2 px-4 pt-5 pb-2 ${isImpersonating ? "mt-12" : ""}`}>
        <Button variant="ghost" size="icon" onClick={() => navigate("/alumno")} className="h-11 w-11 shrink-0 text-muted-foreground" aria-label="Volver a Inicio">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <img src={logo} alt="Ciclismo Reybaud" className="w-8 h-8 shrink-0" />
        <h1 className="min-w-0 text-base font-heading font-semibold text-foreground uppercase tracking-wider break-words">Pausa del próximo mes</h1>
      </header>

      <main className="flex-1 px-4 pb-8">
        <div className="w-full max-w-md mx-auto space-y-4 pt-2 animate-fade-in">
          {estado === "no_disponible" ? (
            <Box>
              <p>Este enlace no está disponible para la cuenta con la que ingresaste. Si te lo enviamos a vos, ingresá con tu cuenta de alumno o escribinos.</p>
              <Escribir />
            </Box>
          ) : q.isLoading ? (
            <p className="text-sm text-muted-foreground py-6">Consultando tu oferta…</p>
          ) : q.isError || !o ? (
            <Box>
              <p>No pudimos consultar tu oferta. No se hizo ningún cambio.</p>
              <Button variant="outline" className="w-full h-11" onClick={() => q.refetch()}>Reintentar</Button>
            </Box>
          ) : (
            <>
              {periodo && (
                <section aria-label="Tu pausa" className="rounded-xl border border-border bg-card p-4 space-y-3">
                  <div className="flex items-center gap-2 text-foreground">
                    <PauseCircle className="w-5 h-5 text-primary shrink-0" />
                    <h2 className="font-heading font-semibold uppercase tracking-wider text-sm">Tu pausa</h2>
                  </div>
                  <dl className="space-y-1.5 text-sm">
                    <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Mes</dt><dd className="text-foreground text-right">{periodo}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Precio</dt><dd className="text-foreground font-mono text-right">{importe}</dd></div>
                  </dl>
                  <ul className="space-y-1.5 text-sm text-muted-foreground">
                    {CONDICIONES.map((t) => (
                      <li key={t} className="flex gap-2 items-start"><Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" /><span>{t}</span></li>
                    ))}
                  </ul>
                </section>
              )}

              {estado === "pagada" && (
                <Box tone="ok"><p><strong>Tu pausa de ese mes ya está paga.</strong> No hay nada más que hacer y no se te cobra de nuevo.</p></Box>
              )}
              {estado === "en_verificacion" && (
                <Box><p><strong>Tu pago está en verificación.</strong> Te avisamos cuando quede confirmado. No hace falta pagar de nuevo.</p></Box>
              )}
              {estado === "vencida" && (
                <Box><p>Esta oferta ya no está vigente porque el mes ya empezó. Si querés pausar, escribinos.</p><Escribir /></Box>
              )}
              {estado === "bloqueada" && (
                <Box tone="warn"><p>{pausaOfertaBloqueoCopy(o.bloqueo)}</p><Escribir /></Box>
              )}

              {(estado === "disponible" || estado === "pendiente_pago") && (
                <div className="space-y-3">
                  {notice && <Box tone="warn"><p>{notice}</p></Box>}
                  {isImpersonating && (
                    <p className="text-xs rounded-lg border border-border bg-card/60 px-3 py-2 text-foreground">
                      <strong>Vista previa.</strong> Solo el alumno puede aceptar su pausa.
                    </p>
                  )}
                  <Button variant="gold" className="w-full h-12 text-base" onClick={aceptar} disabled={!puedeAceptar || accepting || isImpersonating}>
                    {accepting ? "Abriendo el pago…" : "Aceptar y pagar mi pausa"}
                  </Button>
                  <Button variant="ghost" className="w-full h-11 text-muted-foreground" onClick={() => navigate("/alumno")} disabled={accepting}>
                    Ahora no
                  </Button>
                  <p className="text-xs text-muted-foreground text-center">
                    {estado === "pendiente_pago"
                      ? "Tu cuota de pausa ya está registrada: seguís con el pago de esa misma cuota."
                      : "Si no aceptás, no cambia nada: tu plan sigue como está."}
                  </p>
                </div>
              )}

              {(estado === "pagada" || estado === "en_verificacion") && (
                <Button variant="outline" className="w-full h-11" onClick={() => navigate("/alumno/pagos")}>Ver mis planes y pagos</Button>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
};

export default StudentPausaOferta;
