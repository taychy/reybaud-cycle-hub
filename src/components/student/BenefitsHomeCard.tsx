import { Link } from "react-router-dom";
import { ChevronRight, Ticket } from "lucide-react";
import { groupProgress } from "@/lib/groupBenefits";
import { useMyEventBenefits } from "@/hooks/useMyEventBenefits";

/**
 * Acceso desde Inicio a los cupones de carreras. No muestra códigos: solo navega.
 * Aparece únicamente cuando el servidor confirma el acceso; mientras carga, si falla o si no corresponde, no se muestra.
 */
const BenefitsHomeCard = () => {
  const q = useMyEventBenefits();
  if (!q.isSuccess || !q.data?.access) return null;
  const close = q.data.benefits.find(({ group: g }) => g?.can_participate && !g.my_status
    && g.paid_per_block > 1 && groupProgress(g, g.validated).missing === 1);
  return (
  <Link
    to="/alumno/beneficios"
    className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
      <Ticket className="h-5 w-5 text-primary" aria-hidden="true" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-heading font-semibold text-foreground">Mis beneficios y cupones</span>
      <span className="block text-xs text-muted-foreground">{close ? `Falta una inscripción validada en ${close.event_title}. Ya te anotaste?` : "Descuentos y beneficios para alumnos"}</span>
    </span>
    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
  </Link>
  );
};

export default BenefitsHomeCard;
