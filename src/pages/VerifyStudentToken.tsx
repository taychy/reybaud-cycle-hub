import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import logo from "@/assets/logo.png";
import { STUDENT_TOKEN_LENGTH, formatTokenCode, normalizeTokenCode } from "@/lib/eventBenefits";

type Result = { valid: true; title: string; until: string } | { valid: false } | { error: true } | null;

/**
 * Verificación pública para el comercio: dice únicamente si el token acredita a un alumno activo en este momento.
 * No muestra nombre ni ningún otro dato de la persona, no consume descuentos y no acredita inscripción a la carrera.
 */
const VerifyStudentToken = () => {
  const [code, setCode] = useState(() => formatTokenCode(typeof window !== "undefined" ? window.location.hash.slice(1) : ""));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const complete = normalizeTokenCode(code).length === STUDENT_TOKEN_LENGTH;

  const verify = async (value: string) => {
    const clean = normalizeTokenCode(value);
    if (clean.length !== STUDENT_TOKEN_LENGTH) { setResult({ valid: false }); return; }
    setBusy(true); setResult(null);
    try {
      const { data, error } = await supabase.rpc("verify_student_benefit_token", { p_code: clean });
      if (error) { setResult({ error: true }); return; }
      const r = data as { valid?: boolean; benefit_title?: string; expires_at?: string } | null;
      const until = r?.expires_at ? new Date(r.expires_at) : null;
      if (r?.valid === true && until && !Number.isNaN(until.getTime())) {
        setResult({ valid: true, title: r.benefit_title ?? "", until: until.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }) });
      } else setResult({ valid: false });
    } catch { setResult({ error: true }); } finally { setBusy(false); }
  };

  // Al llegar desde el QR, el código viene después de «#» y se verifica solo.
  useEffect(() => {
    const fromLink = normalizeTokenCode(window.location.hash.slice(1));
    if (fromLink.length === STUDENT_TOKEN_LENGTH) void verify(fromLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <main className="mx-auto w-full max-w-md space-y-5">
        <header className="flex items-center gap-3">
          <img src={logo} alt="Ciclismo Reybaud" className="h-10 w-10" />
          <h1 className="font-heading text-lg font-semibold uppercase tracking-wider text-foreground">Verificar alumno activo</h1>
        </header>

        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void verify(code); }}>
          <div className="space-y-1.5">
            <Label htmlFor="token-code">Código del token</Label>
            <Input id="token-code" className="font-mono text-lg tracking-widest" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20}
              placeholder="ABCDE-FGHJK" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setResult(null); }} />
          </div>
          <Button type="submit" className="min-h-[48px] w-full" disabled={busy || !complete}>{busy ? "Verificando…" : "Verificar"}</Button>
        </form>

        {result && "valid" in result && result.valid && (
          <div role="status" className="space-y-2 rounded-xl border border-primary/50 bg-card p-5 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
            <p className="font-heading text-lg font-semibold text-foreground">Alumno activo de Ciclismo Reybaud</p>
            {result.title && <p className="text-sm text-foreground break-words">{result.title}</p>}
            <p className="text-sm text-muted-foreground">Token válido hasta las {result.until}.</p>
          </div>
        )}
        {result && "valid" in result && !result.valid && (
          <div role="alert" className="space-y-2 rounded-xl border border-destructive/40 bg-card p-5 text-center">
            <XCircle className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" />
            <p className="font-heading text-lg font-semibold text-foreground">Token no válido o vencido</p>
            <p className="text-sm text-muted-foreground">Pedile a la persona que genere uno nuevo desde su app de Ciclismo Reybaud.</p>
          </div>
        )}
        {result && "error" in result && (
          <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm text-foreground">No pudimos verificar el token. Revisá la conexión e intentá de nuevo.</p>
        )}

        <p className="text-xs text-muted-foreground">
          Esta verificación solo confirma que el token pertenece a un alumno activo en este momento. No muestra datos personales,
          no descuenta usos del beneficio y no acredita la inscripción a la carrera, que se presenta por separado.
        </p>
      </main>
    </div>
  );
};

export default VerifyStudentToken;
