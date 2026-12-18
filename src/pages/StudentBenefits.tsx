import { useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import BottomNav from "@/components/BottomNav";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import EventBenefitCard from "@/components/benefits/EventBenefitCard";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useMyEventBenefits } from "@/hooks/useMyEventBenefits";
import logo from "@/assets/logo.png";
import { benefitsDeniedMessage } from "@/lib/eventBenefits";

const StudentBenefits = () => {
  const navigate = useNavigate();
  const { isImpersonating } = useImpersonation();
  const q = useMyEventBenefits();
  const denied = q.data && !q.data.access ? benefitsDeniedMessage(q.data.reason) : null;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <ImpersonationBanner />
      <header className={`flex items-center gap-2 px-4 pt-5 pb-2 ${isImpersonating ? "mt-12" : ""}`}>
        <Button variant="ghost" size="icon" onClick={() => navigate("/alumno")} className="h-11 w-11 shrink-0 text-muted-foreground" aria-label="Volver a Inicio">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <img src={logo} alt="Ciclismo Reybaud" className="w-8 h-8 shrink-0" />
        <h1 className="min-w-0 text-base font-heading font-semibold text-foreground uppercase tracking-wider break-words">Mis beneficios y cupones</h1>
      </header>

      <main className="flex-1 px-4 pb-8">
        <div className="w-full max-w-md mx-auto space-y-4 pt-2 animate-fade-in">
          <p className="text-sm text-muted-foreground">Beneficios en comercios y cupones para carreras.</p>

          {q.isLoading && <p role="status" className="text-sm text-muted-foreground">Cargando tus beneficios…</p>}

          {q.isError && (
            <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 space-y-3">
              <p className="text-sm text-foreground">No pudimos cargar tus beneficios. Revisá tu conexión e intentá de nuevo.</p>
              <Button variant="outline" className="min-h-[44px]" onClick={() => q.refetch()} disabled={q.isFetching}>Reintentar</Button>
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

          {q.data?.access && q.data.benefits.map((b) => <EventBenefitCard key={b.id} benefit={b} />)}
        </div>
      </main>

      <BottomNav />
    </div>
  );
};

export default StudentBenefits;
