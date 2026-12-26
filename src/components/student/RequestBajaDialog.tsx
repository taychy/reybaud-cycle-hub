import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  alumnoId: string;
  onSubmitted?: () => void;
}

const MOTIVOS: { value: string; label: string }[] = [
  { value: "economico", label: "Motivo económico" },
  { value: "horarios", label: "Horarios no me funcionan" },
  { value: "lesion_salud", label: "Lesión o salud" },
  { value: "viaje_vacaciones", label: "Viaje / vacaciones largas" },
  { value: "cambio_actividad", label: "Cambio de actividad" },
  { value: "disconforme_servicio", label: "Disconforme con el servicio" },
  { value: "otro", label: "Otro" },
];

export default function RequestBajaDialog({ open, onOpenChange, alumnoId, onSubmitted }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [motivo, setMotivo] = useState("");
  const [comentario, setComentario] = useState("");
  const [confirma, setConfirma] = useState(false);
  const [loading, setLoading] = useState(false);

  const reset = () => { setStep(1); setMotivo(""); setComentario(""); setConfirma(false); };

  const handleClose = (v: boolean) => { if (!v) reset(); onOpenChange(v); };

  const requiereComentario = motivo === "disconforme_servicio" || motivo === "otro";
  const canSubmit = !!motivo && confirma && (!requiereComentario || comentario.trim().length > 3);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setLoading(true);
    const { error } = await supabase.rpc("request_baja_alumno", {
      p_alumno_id: alumnoId,
      p_motivo: motivo,
      p_comentario: comentario || undefined,
      p_motivo_otro_detalle: motivo === "otro" ? comentario : undefined,
      p_origen: "alumno",
    });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Solicitud enviada. Queda en revisión: tus planes siguen igual hasta que administración la apruebe.");
    reset();
    onOpenChange(false);
    onSubmitted?.();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        {step === 1 ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                Solicitar baja de la escuela
              </DialogTitle>
              <DialogDescription>Antes de continuar, revisá qué implica este proceso.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Esto pide la baja de la escuela completa, no de un plan puntual. Enviarla no cambia nada todavía.
              </p>
              <ul className="list-disc list-inside space-y-1.5 text-muted-foreground">
                <li><span className="text-foreground">Cuándo aplica:</span> cuando administración la aprueba. No se fija una fecha automática; si necesitás que sea desde un día puntual, indicalo en el comentario del paso siguiente.</li>
                <li><span className="text-foreground">Mientras está en revisión:</span> tus planes y tu acceso siguen igual, y podés cancelar la solicitud.</li>
                <li><span className="text-foreground">Al aprobarse:</span> se detienen la renovación y los cobros futuros. Si tu mensualidad ya está abonada, conservás tu plan, tu grupo y tu acceso hasta el último día de ese período inclusive, y la baja rige desde el día siguiente. Si no hay un período abonado, la baja rige desde la aprobación y dejás de tener acceso a entrenamientos y comunidad.</li>
                <li><span className="text-foreground">Pagos:</span> enviar la solicitud no genera cobros ni cambia lo que ya pagaste. Si tenés un saldo pendiente o una consulta sobre un pago, administración lo revisa con vos.</li>
                <li>Tu historial (pagos, reservas, facturas) se conserva y podés volver más adelante eligiendo un plan.</li>
              </ul>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => handleClose(false)}>Cancelar</Button>
              <Button onClick={() => setStep(2)}>Continuar</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Contanos el motivo</DialogTitle>
              <DialogDescription>Nos ayuda a mejorar y a contactarte si podemos ofrecer una alternativa.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Motivo *</Label>
                <Select value={motivo} onValueChange={setMotivo}>
                  <SelectTrigger><SelectValue placeholder="Elegí un motivo" /></SelectTrigger>
                  <SelectContent>
                    {MOTIVOS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Comentario {requiereComentario ? "*" : "(opcional)"}</Label>
                <Textarea
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  rows={3}
                  placeholder="Contanos más y, si querés, desde qué fecha pedís la baja"
                />
              </div>
              <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer">
                <Checkbox checked={confirma} onCheckedChange={(v) => setConfirma(!!v)} className="mt-0.5" />
                <span>Entiendo que la baja necesita la aprobación de administración y que, hasta entonces, mis planes siguen igual.</span>
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep(1)}>Atrás</Button>
              <Button variant="destructive" disabled={!canSubmit || loading} onClick={handleSubmit}>
                {loading ? "Enviando..." : "Enviar solicitud"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
