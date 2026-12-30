import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CalendarClock, Check } from "lucide-react";
import { toast } from "sonner";
import { formatPrice } from "@/lib/currency";
import { formatPeriodoPausa, formatDiaPausa, pausaBloqueoCopy, type PausaProgramadaResult } from "@/lib/pausaProgramada";

interface Props {
  open: boolean;
  alumnoId: string;
  onClose: () => void;
  /** Se llama cuando la pausa quedó programada (creada ahora o ya existente). */
  onDone: (result: PausaProgramadaResult) => void;
}

const SUB_ESTADO: Record<string, string> = {
  pendiente: "pendiente de pago",
  activa: "paga",
  conciliado: "paga (conciliada)",
  pendiente_verificacion: "con pago en verificación",
  pago_pendiente: "pendiente de pago",
  acceso_pausado: "pendiente de pago",
};

const callRpc = async (args: Record<string, unknown>): Promise<PausaProgramadaResult> => {
  const { data, error } = await supabase.rpc("admin_programar_pausa_mensual" as any, args as any);
  if (error) throw new Error(error.message);
  if (!data || typeof data !== "object") throw new Error("Respuesta vacía");
  return data as unknown as PausaProgramadaResult;
};

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-3">
    <span className="text-muted-foreground shrink-0">{label}</span>
    <span className="text-foreground text-right">{children}</span>
  </div>
);

const ProgramarPausaDialog = ({ open, alumnoId, onClose, onDone }: Props) => {
  const [confirmado, setConfirmado] = useState(false);
  const [saving, setSaving] = useState(false);
  const inflight = useRef(false);

  const q = useQuery({
    queryKey: ["pausa-programada-preview", alumnoId],
    queryFn: () => callRpc({ p_alumno_id: alumnoId }),
    enabled: open && !!alumnoId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (open) setConfirmado(false);
  }, [open, alumnoId]);

  const p = q.data;
  const periodo = p ? formatPeriodoPausa(p.periodo_inicio, p.periodo_fin) : "";
  const importe = p ? formatPrice(Number(p.precio), p.moneda) : "";
  const puedeProgramar = !!p && p.ok && !p.ya_programada && !p.bloqueo && !q.isFetching && !q.isError;

  const handleConfirm = async () => {
    if (!p || !puedeProgramar || !confirmado || inflight.current) return;
    inflight.current = true;
    setSaving(true);
    try {
      const r = await callRpc({
        p_alumno_id: alumnoId,
        p_periodo: p.periodo_inicio,
        p_precio_esperado: p.precio,
        p_confirmar: true,
      });
      if (r.ok && (r.creada || r.ya_programada)) {
        toast.success(r.creada ? `Pausa programada: ${formatPeriodoPausa(r.periodo_inicio, r.periodo_fin)}` : "La pausa ya estaba programada para ese mes");
        onDone(r);
        return;
      }
      setConfirmado(false);
      toast.error(pausaBloqueoCopy(r.bloqueo, r.detalle));
      await q.refetch();
    } catch (e: any) {
      toast.error("No se pudo programar la pausa", { description: e?.message });
    } finally {
      inflight.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-md max-h-[85dvh] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-amber-500/10 flex items-center justify-center">
              <CalendarClock className="w-5 h-5 text-amber-400" />
            </div>
            <DialogTitle>Programar pausa del próximo mes</DialogTitle>
          </div>
          <DialogDescription className="pt-2">
            Deja programada la pausa para el mes calendario completo que viene. Es distinta de la pausa inmediata: hoy no cambia nada.
          </DialogDescription>
        </DialogHeader>

        {q.isLoading || (q.isFetching && !p) ? (
          <p className="text-sm text-muted-foreground py-4">Consultando…</p>
        ) : q.isError || !p ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm space-y-2">
            <p className="text-foreground">No pudimos consultar los datos de la pausa. No se guardó nada.</p>
            <Button variant="outline" size="sm" onClick={() => q.refetch()}>Reintentar</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-card/60 p-3 space-y-1.5 text-sm">
              <Row label="Alumno">{p.alumno || "—"}</Row>
              <Row label="Período">{periodo} <span className="text-muted-foreground">(mes completo)</span></Row>
              <Row label="Plan">{p.plan_pausa}</Row>
              <Row label="Importe"><span className="font-mono">{importe}</span> <span className="text-muted-foreground">· pendiente de pago</span></Row>
              <Row label="Plan de retorno">{p.plan_retorno?.nombre || "Sin plan anterior registrado"}</Row>
            </div>

            {p.ya_programada ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-foreground">
                Ya hay una pausa para ese período ({SUB_ESTADO[p.estado || ""] || p.estado}). No hace falta programarla de nuevo.
              </div>
            ) : p.bloqueo ? (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-foreground">
                {pausaBloqueoCopy(p.bloqueo, p.detalle)}
              </div>
            ) : (
              <>
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  {[
                    "El mes actual queda intacto: no se cancela ni se modifica el plan vigente, sus pagos ni el acceso.",
                    "No se registra ningún pago ni débito: la pausa queda pendiente de pago.",
                    "No se envía ningún aviso al alumno.",
                    `La pausa empieza a regir el ${formatDiaPausa(p.periodo_inicio)} y ese mes no se genera la cuota normal.`,
                  ].map((t) => (
                    <li key={t} className="flex gap-2 items-start">
                      <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
                <label className="flex items-start gap-2 text-sm text-foreground cursor-pointer">
                  <Checkbox checked={confirmado} onCheckedChange={(v) => setConfirmado(v === true)} className="mt-0.5" />
                  <span>Confirmo programar la pausa de {p.alumno || "este alumno"} para {periodo} por {importe}.</span>
                </label>
              </>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {puedeProgramar ? "Cancelar" : "Cerrar"}
          </Button>
          {puedeProgramar && (
            <Button variant="gold" onClick={handleConfirm} disabled={!confirmado || saving}>
              {saving ? "Programando…" : "Programar pausa"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProgramarPausaDialog;
