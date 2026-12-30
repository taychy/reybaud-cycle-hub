import { Button } from "@/components/ui/button";
import { DEBT_PAY_COPY, pendienteAnchor } from "@/lib/portalPagos";
import { UPCOMING_ESTADO_LABEL, type UpcomingRow } from "@/lib/proximosMeses";

interface Props {
  rows: UpcomingRow[];
  /** Ver como usuario: se ve la acción que tendría el alumno, sin poder operarla. */
  readOnly: boolean;
  payingKey: string | null;
  highlightSubId?: string | null;
  formatPrice: (amount: number, currency: string) => string;
  onPay: (row: UpcomingRow) => void;
  onMore: () => void;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «Próximos meses»: cuotas futuras ya generadas (importe real) y proyecciones sin cargo creado (importe estimado). */
export default function ProximosMesesSection({ rows, readOnly, payingKey, highlightSubId, formatPrice, onPay, onMore }: Props) {
  if (rows.length === 0) return null;
  return (
    <section id="proximos-meses" aria-label="Próximos meses" className="scroll-mt-4 space-y-3">
      <div>
        <h2 className="text-sm font-heading font-semibold uppercase tracking-wider text-muted-foreground">Próximos meses</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Podés adelantar tus mensualidades, de a una y en orden. Mirar no genera ningún cargo: el mes se registra recién cuando confirmás el pago.
        </p>
      </div>
      {readOnly && (
        <p className="text-xs rounded-lg border border-border bg-card/60 px-3 py-2 text-foreground">
          <strong>Vista previa.</strong> Ves la acción que tendría el alumno; desde acá no se puede pagar por él.
        </p>
      )}
      <ul className="space-y-2">
        {rows.map((r) => {
          const highlighted = !!r.subId && highlightSubId === r.subId;
          return (
            <li
              key={r.key}
              id={r.subId ? pendienteAnchor(r.subId) : undefined}
              data-testid={`proximo-${r.key}`}
              className={`scroll-mt-4 rounded-lg border bg-muted/40 p-3 space-y-2 ${highlighted ? "border-primary ring-1 ring-primary" : "border-border"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{cap(r.periodo)}</p>
                  <p className="text-xs text-foreground/80 truncate">{r.planNombre}</p>
                  <p className="text-[11px] text-muted-foreground">{UPCOMING_ESTADO_LABEL[r.estado]}</p>
                </div>
                <div className="text-right shrink-0">
                  {r.estado !== "pausa" && (
                    <>
                      <p className="text-base font-semibold text-foreground">{r.amount == null ? "A confirmar" : formatPrice(r.amount, r.moneda)}</p>
                      <p className="text-[11px] text-muted-foreground">{r.amountKind === "real" ? "Importe de la cuota" : "Estimado · se confirma al pagar"}</p>
                    </>
                  )}
                </div>
              </div>
              {r.action.type === "pay" && (
                <Button variant="gold" size="sm" className="w-full" disabled={readOnly || payingKey !== null} onClick={() => onPay(r)}>
                  {readOnly ? "Pagar · vista previa" : payingKey === r.key ? "Verificando..." : "Pagar"}
                </Button>
              )}
              {r.action.type === "anterior" && <p className="text-xs text-muted-foreground">Pagá primero {r.action.label}.</p>}
              {r.action.type === "coordinar" && <p className="text-xs text-muted-foreground">{DEBT_PAY_COPY[r.action.motivo]}</p>}
              {r.estado === "automatico" && <p className="text-xs text-muted-foreground">Se cobra solo con tu débito automático: no hace falta pagarlo acá.</p>}
            </li>
          );
        })}
      </ul>
      <Button variant="outline" size="sm" className="w-full" onClick={onMore}>Ver más</Button>
    </section>
  );
}
