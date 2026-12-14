import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPrice } from "@/lib/currency";
import { CheckCircle2, Circle, Loader2, Split } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import {
  centavosDe, parseImporteCentavos, pasoRefacturacion, validarItemsRefacturacion,
  type RefacturacionItem,
} from "@/lib/refacturacion";
import type { CreditNoteInvoice } from "./CreditNoteModal";

export interface RefacturacionPlan {
  id: string;
  factura_origen_id: string;
  nota_credito_id: string | null;
  factura_reemplazo_id: string | null;
  items: RefacturacionItem[];
  total_centavos: number;
  nc_idempotency_key: string;
}

export interface RefacturacionNota {
  monto: number;
  estado: string;
  cae: string | null;
  numero_comprobante: string | null;
  letra_comprobante?: string | null;
}

export interface RefacturacionReemplazo {
  id: string;
  estado: string;
  cae: string | null;
  numero_comprobante: string | null;
  error_detalle: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  factura: CreditNoteInvoice | null;
  plan: RefacturacionPlan | null;
  notas: RefacturacionNota[];
  reemplazo: RefacturacionReemplazo | null;
  onChanged: () => void | Promise<void>;
}

const TIPO_NC: Record<number, string> = { 1: "Nota de Crédito A", 6: "Nota de Crédito B", 11: "Nota de Crédito C" };
const fmtInput = (centavos: number) =>
  (centavos / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function RefacturacionModal({ open, onOpenChange, factura, plan, notas, reemplazo, onChanged }: Props) {
  const [desc, setDesc] = useState(["", ""]);
  const [imp, setImp] = useState(["", ""]);
  const [busy, setBusy] = useState<null | "guardar" | "nc" | "reemplazo">(null);

  const total = centavosDe(factura?.monto);
  const moneda = (factura?.moneda || "ARS") as any;
  const money = (centavos: number) => formatPrice(centavos / 100, moneda);
  const facturaId = factura?.id;
  const planKey = plan ? JSON.stringify(plan.items) : "";

  useEffect(() => {
    if (!open) return;
    setDesc([plan?.items?.[0]?.descripcion || "", plan?.items?.[1]?.descripcion || ""]);
    setImp([
      plan?.items?.[0] ? fmtInput(plan.items[0].importe_centavos) : "",
      plan?.items?.[1] ? fmtInput(plan.items[1].importe_centavos) : "",
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facturaId, planKey]);

  const validacion = useMemo(
    () => validarItemsRefacturacion(
      [0, 1].map((i) => ({ descripcion: desc[i], importe_centavos: parseImporteCentavos(imp[i]) })),
      total,
    ),
    [desc, imp, total],
  );
  const guardado = Boolean(plan) && validacion.ok && JSON.stringify(validacion.items) === planKey;
  const paso = pasoRefacturacion({ totalCentavos: total, planGuardado: Boolean(plan), notas, reemplazo });
  const editable = !reemplazo && paso !== "bloqueada_parcial";
  const ncTotal = notas.find((n) => n.estado === "emitida" && n.cae && centavosDe(n.monto) === total);
  const ncLabel = TIPO_NC[Number(factura?.tipo_comprobante)] || "Nota de crédito";

  const completarSegundo = () => {
    const primero = parseImporteCentavos(imp[0]);
    if (primero != null && primero > 0 && primero < total) setImp([imp[0], fmtInput(total - primero)]);
  };

  const guardar = async () => {
    if (!factura || !validacion.ok) return;
    setBusy("guardar");
    try {
      const { error } = await supabase.rpc("admin_prepare_refacturacion" as any, {
        p_factura_id: factura.id, p_items: validacion.items,
      } as any);
      if (error) throw new Error(error.message);
      toast({ title: "Preparación guardada", description: "Todavía no se emitió nada en ARCA." });
      await onChanged();
    } catch (e: any) {
      toast({ title: "No se pudo guardar la preparación", description: e.message, variant: "destructive" });
    } finally { setBusy(null); }
  };

  const emitirNc = async () => {
    if (!factura || !plan || !guardado || paso !== "emitir_nc") return;
    const ok = window.confirm(
      `Vas a emitir una ${ncLabel} REAL ante ARCA por el TOTAL de ${money(total)}.\n\n` +
      `Factura asociada: ${factura.numero_comprobante}\nCliente: ${factura.cliente_nombre}\n\n` +
      `Una vez autorizada por ARCA no se puede borrar. ¿Confirmás la emisión?`,
    );
    if (!ok) return;
    setBusy("nc");
    try {
      const { data, error } = await supabase.functions.invoke("emit-nota-credito-afip", {
        body: {
          factura_id: factura.id,
          monto: total / 100,
          motivo: "Refacturación en dos ítems",
          // Clave fija de esta refacturación: un reintento nunca genera otra nota de crédito.
          idempotency_key: plan.nc_idempotency_key,
        },
      });
      const payload = data as any;
      if (error || payload?.error) throw new Error(payload?.error || error?.message || "No se pudo emitir la nota de crédito");
      toast({ title: `${ncLabel} emitida`, description: `${payload.numero_comprobante || "Comprobante autorizado"} · CAE ${payload.cae || "—"}` });
    } catch (e: any) {
      toast({ title: "No se pudo emitir la nota de crédito", description: e.message, variant: "destructive" });
    } finally {
      await onChanged();
      setBusy(null);
    }
  };

  const emitirReemplazo = async () => {
    if (!factura || !plan || paso !== "emitir_reemplazo") return;
    const items = reemplazo ? plan.items : validacion.items;
    if (!reemplazo && !guardado) return;
    const ok = window.confirm(
      `Vas a emitir una factura REAL ante ARCA por ${money(total)} que reemplaza a la ${factura.numero_comprobante}.\n\n` +
      items.map((it, i) => `Ítem ${i + 1}: ${it.descripcion} — ${money(it.importe_centavos)}`).join("\n") +
      `\n\nCliente: ${factura.cliente_nombre}\nNo registra un cobro nuevo. ¿Confirmás la emisión?`,
    );
    if (!ok) return;
    setBusy("reemplazo");
    try {
      // El servidor crea una única factura de reemplazo y solo con la nota de crédito total autorizada.
      const { data: created, error: createErr } = await supabase.rpc("admin_crear_factura_reemplazo" as any, {
        p_refacturacion_id: plan.id,
      } as any);
      if (createErr) throw new Error(createErr.message);
      const reemplazoId = (created as any)?.factura_reemplazo_id;
      if (!reemplazoId) throw new Error("No se pudo crear la factura de reemplazo");
      const { data, error } = await supabase.functions.invoke("emit-factura-afip", { body: { factura_id: reemplazoId } });
      const payload = data as any;
      if (error || payload?.error) throw new Error(payload?.error || error?.message || "No se pudo emitir la factura");
      toast({ title: "Factura de reemplazo emitida", description: `${payload.numero_comprobante || "Comprobante autorizado"} · CAE ${payload.cae || "—"}` });
    } catch (e: any) {
      toast({ title: "No se pudo emitir la factura de reemplazo", description: e.message, variant: "destructive" });
    } finally {
      await onChanged();
      setBusy(null);
    }
  };

  const previewItems = reemplazo && plan ? plan.items : validacion.items;
  const pasos: { label: string; done: boolean; detail?: string }[] = [
    { label: "Preparar los dos ítems", done: Boolean(plan), detail: plan && !guardado && editable ? "Hay cambios sin guardar" : undefined },
    { label: "Nota de crédito total autorizada", done: Boolean(ncTotal), detail: ncTotal?.numero_comprobante ? `N° ${ncTotal.numero_comprobante}` : paso === "nc_en_proceso" ? "En proceso" : undefined },
    { label: "Factura de reemplazo emitida", done: paso === "completa", detail: reemplazo?.numero_comprobante ? `N° ${reemplazo.numero_comprobante}` : paso === "reemplazo_en_proceso" ? "En proceso" : undefined },
  ];

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Split className="w-4 h-4" /> Refacturar en dos ítems</DialogTitle>
          <DialogDescription>
            Reemplaza esta factura por una sola factura nueva con dos renglones. Primero se emite la nota de crédito total y recién después la nueva factura. No registra cobros ni modifica la caja.
          </DialogDescription>
        </DialogHeader>

        {factura && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/20 p-3 text-sm space-y-1">
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Factura original</span><span className="font-medium">N° {factura.numero_comprobante}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Cliente</span><span className="font-medium text-right">{factura.cliente_nombre}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Total</span><span className="font-bold">{money(total)}</span></div>
            </div>

            <ol className="space-y-1 text-xs">
              {pasos.map((p, i) => (
                <li key={p.label} className="flex items-center gap-2">
                  {p.done ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4 text-muted-foreground" />}
                  <span className={p.done ? "font-medium" : "text-muted-foreground"}>{i + 1}. {p.label}</span>
                  {p.detail && <span className="text-muted-foreground">· {p.detail}</span>}
                </li>
              ))}
            </ol>

            {paso === "bloqueada_parcial" ? (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                Esta factura tiene una nota de crédito parcial. El reemplazo solo se habilita con una nota de crédito por el total.
              </p>
            ) : (
              <>
                <fieldset className="space-y-3">
                  {[0, 1].map((i) => (
                    <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`refact-desc-${i}`} className="text-xs">Descripción del ítem {i + 1}</Label>
                        <Input id={`refact-desc-${i}`} value={desc[i]} maxLength={200} disabled={!editable || Boolean(busy)}
                          onChange={(e) => setDesc(i === 0 ? [e.target.value, desc[1]] : [desc[0], e.target.value])} />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`refact-imp-${i}`} className="text-xs">Importe del ítem {i + 1}</Label>
                        <Input id={`refact-imp-${i}`} value={imp[i]} inputMode="decimal" placeholder="0,00" disabled={!editable || Boolean(busy)}
                          onChange={(e) => setImp(i === 0 ? [e.target.value, imp[1]] : [imp[0], e.target.value])}
                          onBlur={i === 0 && !imp[1] ? completarSegundo : undefined} />
                      </div>
                    </div>
                  ))}
                </fieldset>

                {editable && !validacion.ok && (desc.some(Boolean) || imp.some(Boolean)) && (
                  <ul role="alert" className="text-xs text-destructive space-y-0.5">
                    {validacion.errores.map((e) => <li key={e}>{e}</li>)}
                    {validacion.diferenciaCentavos !== 0 && (
                      <li>{validacion.diferenciaCentavos > 0
                        ? `Falta asignar ${money(validacion.diferenciaCentavos)}`
                        : `Sobran ${money(-validacion.diferenciaCentavos)}`}</li>
                    )}
                  </ul>
                )}

                <div className="rounded-lg border border-border p-3 text-sm space-y-1.5" aria-label="Vista previa">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Vista previa</p>
                  <div className="flex justify-between gap-3 text-xs"><span>{ncLabel} total sobre N° {factura.numero_comprobante}</span><span className="text-destructive font-medium">− {money(total)}</span></div>
                  <div className="border-t border-border pt-1.5 text-xs text-muted-foreground">Nueva factura · mismo cliente, emisor y moneda</div>
                  {[0, 1].map((i) => (
                    <div key={i} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{previewItems[i]?.descripcion || `Ítem ${i + 1}`}</span>
                      <span className="tabular-nums shrink-0">{money(previewItems[i]?.importe_centavos || 0)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-bold">
                    <span>Total nueva factura</span>
                    <span className="tabular-nums">{money((previewItems[0]?.importe_centavos || 0) + (previewItems[1]?.importe_centavos || 0))}</span>
                  </div>
                </div>

                {reemplazo?.error_detalle && paso !== "completa" && (
                  <p role="alert" className="text-xs text-destructive">Último intento de emisión: {reemplazo.error_detalle}</p>
                )}
                <p className="text-[11px] text-muted-foreground">
                  ARCA autoriza el importe total; el detalle de los dos renglones figura en el PDF de la factura.
                </p>
              </>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2 flex-wrap">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={Boolean(busy)}>Cerrar</Button>
          {editable && (
            <Button variant={guardado ? "outline" : "default"} onClick={guardar} disabled={Boolean(busy) || !validacion.ok || guardado}>
              {busy === "guardar" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
              {guardado ? "Preparación guardada" : "Guardar preparación"}
            </Button>
          )}
          {paso === "emitir_nc" && (
            <Button onClick={emitirNc} disabled={Boolean(busy) || !guardado}>
              {busy === "nc" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
              Emitir nota de crédito total
            </Button>
          )}
          {paso === "emitir_reemplazo" && (
            <Button onClick={emitirReemplazo} disabled={Boolean(busy) || (!reemplazo && !guardado)}>
              {busy === "reemplazo" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
              Emitir factura de reemplazo
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
