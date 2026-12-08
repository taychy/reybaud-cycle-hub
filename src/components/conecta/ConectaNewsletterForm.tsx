import { useId, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CONECTA_CONSENT_VERSION, CONECTA_SOURCE, extractUtm, newsletterEmailSchema } from "@/lib/conecta";

const SERVER_ERRORS: Record<string, string> = {
  invalid_email: "Revisá el email: no parece válido.",
  consent_required: "Necesitamos tu consentimiento para sumarte.",
};
const GENERIC_ERROR = "No pudimos registrar tu suscripción. Probá de nuevo en unos minutos.";

/** Alta a novedades: solo email + consentimiento explícito. Confirma únicamente si el servidor guardó. */
export default function ConectaNewsletterForm() {
  const { search } = useLocation();
  const emailId = useId();
  const consentId = useId();
  const errorId = useId();
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (value: string) => {
      const { data, error: rpcError } = await supabase.rpc("subscribe_marketing_newsletter", {
        p_email: value,
        p_consent: true,
        p_consent_version: CONECTA_CONSENT_VERSION,
        p_source: CONECTA_SOURCE,
        p_utm: extractUtm(search),
        p_website: website,
      });
      if (rpcError) throw new Error(GENERIC_ERROR);
      const result = data as { ok?: boolean; error?: string } | null;
      if (result?.ok !== true) throw new Error(SERVER_ERRORS[result?.error ?? ""] ?? GENERIC_ERROR);
    },
    onError: (e: Error) => setError(e.message),
  });

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (mutation.isPending) return;
    const parsed = newsletterEmailSchema.safeParse(email);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (!consent) return setError("Marcá la casilla para aceptar recibir novedades.");
    setError(null);
    mutation.mutate(parsed.data);
  };

  if (mutation.isSuccess) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-4">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
        <div>
          <p className="font-heading text-base font-semibold uppercase tracking-wide">¡Listo! Registramos tu suscripción</p>
          <p className="mt-1 text-sm text-muted-foreground">Te vamos a escribir solo con novedades de Ciclismo Reybaud. Podés darte de baja cuando quieras.</p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <div>
        <label htmlFor={emailId} className="mb-1.5 block text-sm font-medium">Tu email</label>
        <div className="relative">
          <Mail aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={emailId} type="email" inputMode="email" autoComplete="email" maxLength={255} required
            placeholder="nombre@ejemplo.com" className="h-12 pl-9 text-base"
            value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }}
            aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
          />
        </div>
      </div>
      {/* Campo trampa para bots: oculto a personas y lectores de pantalla. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Sitio web<input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
      </div>
      <div className="flex items-start gap-3">
        <input id={consentId} type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setError(null); }} className="mt-0.5 h-5 w-5 shrink-0 rounded border-border accent-primary" />
        <label htmlFor={consentId} className="text-sm leading-snug text-muted-foreground">
          Acepto recibir novedades de Ciclismo Reybaud por email y la{" "}
          <Link to="/politica-privacidad" target="_blank" rel="noopener" className="font-medium text-cyan underline underline-offset-2">Política de privacidad</Link>.
          Puedo darme de baja cuando quiera.
        </label>
      </div>
      {error && <p id={errorId} role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      <Button type="submit" variant="gold" size="lg" className="h-12 w-full" disabled={mutation.isPending}>
        {mutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando…</> : "Suscribirme"}
      </Button>
    </form>
  );
}
