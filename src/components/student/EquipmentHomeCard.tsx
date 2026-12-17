import { Link } from "react-router-dom";
import { Backpack, ChevronRight } from "lucide-react";

/** Acceso desde Inicio al checklist «Mi equipamiento». */
const EquipmentHomeCard = () => (
  <Link
    to="/alumno/equipamiento"
    className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
      <Backpack className="h-5 w-5 text-primary" aria-hidden="true" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-heading font-semibold text-foreground">Mi equipamiento</span>
      <span className="block text-xs text-muted-foreground">Qué tenés y qué te falta para pedalear</span>
    </span>
    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
  </Link>
);

export default EquipmentHomeCard;
