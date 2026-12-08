import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, ExternalLink, Lock, Ticket } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import BottomNav from "@/components/BottomNav";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import logo from "@/assets/logo.png";
import { benefitsDeniedMessage, copyText, formatBenefitDate, isSafeHttpsUrl, parseMyRaceBenefits, type RaceBenefit } from "@/lib/raceBenefits";

const BenefitCard = ({ benefit }: { benefit: RaceBenefit }) => {
  const [copied, setCopied] = useState<string | null>(null);
  const link = isSafeHttpsUrl(benefit.registration_url) ? benefit.registration_url : null;
  const image = isSafeHttpsUrl(benefit.image_url) ? benefit.image_url : null;

  const onCopy = async (code: string) => {
    if (await copyText(code)) {
      setCopied(code);
      toast.success("Código copiado");
      window.setTimeout(() => setCopied((c) => (c === code ? null : c)), 2500);
    } else {
      toast.error("No pudimos copiar el código. Mantenelo presionado para copiarlo a mano.");
    }
  };

  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card" aria-label={benefit.race_name}>
      {image && <img src={image} alt="" loading="lazy" className="h-32 w-full object-cover" />}
      <div className="space-y-3 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">{benefit.discount_label}</p>
          <h2 className="font-heading text-lg font-semibold text-foreground break-words">{benefit.race_name}</h2>
          <p className="text-xs text-muted-foreground">Válido del {formatBenefitDate(benefit.valid_from)} al {formatBenefitDate(benefit.valid_until)}</p>
        </div>
        {benefit.description && <p className="whitespace-pre-line text-sm text-muted-foreground break-words">{benefit.description}</p>}
        <ul className="space-y-2">
          {benefit.codes.map((c) => (
            <li key={`${c.distance_label ?? ""}|${c.code}`} className="flex items-center gap-3 rounded-lg border border-dashed border-border bg-background px-3 py-2">
              <div className="min-w-0 flex-1">
                {c.distance_label && <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{c.distance_label}</p>}
                <p className="select-all break-all font-mono text-base font-semibold text-foreground">{c.code}</p>
              </div>
              <Button type="button" size="sm" variant="outline" className="shrink-0 gap-1.5" onClick={() => onCopy(c.code)} aria-label={`Copiar código ${c.code}`}>
                {copied === c.code ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
                {copied === c.code ? "Copiado" : "Copiar"}
              </Button>
            </li>
          ))}
        </ul>
        {link && (
          <Button asChild variant="gold" className="w-full gap-2">
            <a href={link} target="_blank" rel="noopener noreferrer">Ir a la inscripción <ExternalLink className="h-4 w-4" /></a>
          </Button>
        )}
      </div>
    </article>
  );
};

const StudentBenefits = () => {
  const navigate = useNavigate();
  const { isImpersonating } = useImpersonation();
  const q = useQuery({
    queryKey: ["my-race-benefits"],
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_race_benefits");
      if (error) throw error;
      return parseMyRaceBenefits(data);
    },
  });

  const denied = q.data && !q.data.access ? benefitsDeniedMessage(q.data.reason) : null;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <ImpersonationBanner />
      <header className={`flex items-center gap-3 px-5 pt-5 pb-2 ${isImpersonating ? "mt-12" : ""}`}>
        <Button variant="ghost" size="icon" onClick={() => navigate("/alumno")} className="text-muted-foreground" aria-label="Volver a Inicio">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <img src={logo} alt="Ciclismo Reybaud" className="w-8 h-8" />
        <h1 className="text-lg font-heading font-semibold text-foreground uppercase tracking-wider">Mis beneficios y cupones</h1>
      </header>

      <main className="flex-1 px-4 pb-8">
        <div className="w-full max-w-md mx-auto space-y-4 pt-2 animate-fade-in">
          <p className="text-sm text-muted-foreground">Descuentos exclusivos para alumnos en carreras y eventos.</p>

          {q.isLoading && <p role="status" className="text-sm text-muted-foreground">Cargando tus beneficios…</p>}

          {q.isError && (
            <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 space-y-3">
              <p className="text-sm text-foreground">No pudimos cargar tus beneficios. Revisá tu conexión e intentá de nuevo.</p>
              <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>Reintentar</Button>
            </div>
          )}

          {denied && (
            <div className="rounded-xl border border-border bg-card p-5 text-center space-y-2">
              <Lock className="mx-auto h-6 w-6 text-muted-foreground" aria-hidden="true" />
              <p className="font-heading font-semibold text-foreground">{denied.title}</p>
              <p className="text-sm text-muted-foreground">{denied.body}</p>
            </div>
          )}

          {q.data?.access && q.data.benefits.length === 0 && (
            <div className="rounded-xl border border-border bg-card p-5 text-center space-y-2">
              <Ticket className="mx-auto h-6 w-6 text-primary" aria-hidden="true" />
              <p className="font-heading font-semibold text-foreground">Todavía no hay cupones disponibles</p>
              <p className="text-sm text-muted-foreground">Cuando haya un descuento vigente para una carrera, lo vas a ver acá.</p>
            </div>
          )}

          {q.data?.access && q.data.benefits.map((b) => <BenefitCard key={b.id} benefit={b} />)}
        </div>
      </main>

      <BottomNav />
    </div>
  );
};

export default StudentBenefits;
