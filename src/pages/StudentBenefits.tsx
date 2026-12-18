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

          {q.data?.access && (
            <details className="group rounded-xl border border-border bg-card text-sm text-card-foreground">
              <summary className="cursor-pointer p-4 marker:text-primary">
                <span className="font-heading font-semibold">SCOTT · Pilar y San Isidro</span>
                <span className="block mt-1">Hasta 15% de descuento y 2×1 en service</span>
                <span className="block mt-2 font-medium text-primary group-open:hidden">Ver beneficios y condiciones</span>
                <span className="hidden mt-2 font-medium text-primary group-open:block">Ocultar detalles</span>
              </summary>
              <div className="divide-y divide-border px-4 border-t border-border">
                <section className="py-4 space-y-2">
                  <h2 className="font-semibold">Para alumnos Reybaud</h2>
                  <p><strong>Bicicletas y accesorios</strong> · 10% de descuento en efectivo o por transferencia.</p>
                  <p><strong>Repuestos durante el service</strong> · 15% de descuento en efectivo o 10% de descuento y 3 cuotas sin interés.</p>
                </section>
                <section className="py-4 space-y-2">
                  <h2 className="font-semibold">Carreras objetivo de la escuela</h2>
                  <p><strong>2×1 en service</strong> para alumnos Reybaud. Un service antes y otro después de cada carrera objetivo.</p>
                </section>
                <section className="py-4 space-y-2">
                  <h2 className="font-semibold">Scott Marathon 2027</h2>
                  <p><strong>Alumnos Reybaud</strong> · Diagnóstico gratuito de la bicicleta para la carrera.</p>
                  <p className="font-medium">Si participás en la carrera</p>
                  <ul className="list-disc pl-5 space-y-2 marker:text-primary">
                    <li>Recarga de líquido tubeless sin cargo.</li>
                    <li>10% de descuento en efectivo en una bicicleta Scott nueva.</li>
                    <li>Accesorios e indumentaria con 15% de descuento en efectivo o 10% de descuento y 3 cuotas sin interés.</li>
                  </ul>
                </section>
              </div>
            </details>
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
