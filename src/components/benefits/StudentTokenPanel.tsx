import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { formatTokenCode, formatTokenRemaining, tokenDeniedMessage, tokenVerifyUrl } from "@/lib/eventBenefits";

interface Token { code: string; expiresAt: number }
const TOKEN_MINUTES = 10;

/**
 * «Mostrar token de alumno activo»: pide al servidor un código individual de 10 minutos y lo muestra con su QR.
 * El servidor decide si corresponde (ficha activa y plan vigente); el token no consume descuentos ni acredita la carrera.
 */
const StudentTokenPanel = ({ benefitId }: { benefitId: string }) => {
  const [token, setToken] = useState<Token | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const issue = async () => {
    setBusy(true); setMessage(null);
    try {
      const { data, error } = await supabase.rpc("issue_student_benefit_token", { p_benefit_id: benefitId });
      const r = data as { ok?: boolean; reason?: string; code?: string; expires_at?: string } | null;
      const expiresAt = r?.expires_at ? Date.parse(r.expires_at) : NaN;
      if (error || !r) { setToken(null); setMessage("No pudimos generar el token. Revisá tu conexión e intentá de nuevo."); return; }
      if (r.ok !== true || typeof r.code !== "string" || !Number.isFinite(expiresAt)) { setToken(null); setMessage(tokenDeniedMessage(r.reason ?? "")); return; }
      // Los 10 minutos se cuentan desde que llega el token, sin depender de que el reloj del teléfono esté en hora.
      // El vencimiento real lo decide el servidor al validar.
      const received = Date.now();
      setNow(received);
      setToken({ code: r.code, expiresAt: received + TOKEN_MINUTES * 60_000 });
    } catch {
      setToken(null); setMessage("No pudimos generar el token. Revisá tu conexión e intentá de nuevo.");
    } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!token) { setQr(null); return; }
    let alive = true;
    QRCode.toDataURL(tokenVerifyUrl(window.location.origin, token.code), { margin: 1, width: 240 })
      .then((url) => { if (alive) setQr(url); })
      .catch(() => { if (alive) setQr(null); });
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [token]);

  const left = token ? token.expiresAt - now : 0;
  useEffect(() => {
    if (token && left <= 0) { setToken(null); setMessage("El token venció. Generá uno nuevo cuando lo necesites."); }
  }, [token, left]);

  return (
    <section className="space-y-3 rounded-lg border border-dashed border-border bg-background p-3" aria-label="Token de alumno activo">
      {token && left > 0 ? (
        <div className="space-y-3 text-center">
          <p className="flex items-center justify-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> Alumno activo · mostralo en el comercio
          </p>
          <p className="select-all font-mono text-2xl font-semibold tracking-widest text-foreground" aria-label="Código del token">{formatTokenCode(token.code)}</p>
          {qr && <img src={qr} alt="Código QR para verificar el token" width={200} height={200} className="mx-auto rounded-md bg-white p-2" />}
          <p role="timer" className="text-sm font-medium text-foreground">Vence en {formatTokenRemaining(left)}</p>
          <Button type="button" variant="outline" className="min-h-[44px] w-full" onClick={issue} disabled={busy}>Generar uno nuevo</Button>
        </div>
      ) : (
        <Button type="button" variant="cyan" className="min-h-[48px] w-full gap-2 text-base" onClick={issue} disabled={busy}>
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          {busy ? "Generando…" : "Mostrar token de alumno activo"}
        </Button>
      )}
      {message && <p role="alert" className="text-sm text-foreground">{message}</p>}
      <p className="text-xs text-muted-foreground">
        El token es personal, dura 10 minutos y solo acredita que sos alumno activo de Ciclismo Reybaud. No descuenta usos del beneficio
        ni acredita tu inscripción a la carrera: eso se presenta aparte en el comercio.
      </p>
    </section>
  );
};

export default StudentTokenPanel;
