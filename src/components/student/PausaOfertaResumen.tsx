import { Check, PauseCircle } from "lucide-react";

export const PAUSA_CONDICIONES = [
  "Durante ese mes no tomás clases.",
  "Conservás tu lugar y tus grupos para la vuelta.",
  "Tu plan y tus pagos de este mes no cambian.",
  "Pagás solo esta cuota, sin débito automático.",
];

/** Mes, precio y condiciones de la pausa. Solo muestra: no consulta ni escribe nada. */
export default function PausaOfertaResumen({ periodo, importe }: { periodo: string; importe: string }) {
  return (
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
        {PAUSA_CONDICIONES.map((t) => (
          <li key={t} className="flex gap-2 items-start"><Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" /><span>{t}</span></li>
        ))}
      </ul>
    </section>
  );
}
