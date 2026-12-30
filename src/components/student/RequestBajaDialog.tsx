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
import { PausaAlternativaAviso, PausaAlternativaPanel, usePausaAlternativa } from "@/components/student/PausaAlternativaBaja";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  alumnoId: string;
  onSubmitted?: () => void;
  /** Para pruebas: por defecto abre el pago normal de la cuota de pausa. */
  onPausaAccepted?: (suscripcionId: string) => void;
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

export default function RequestBajaDialog({ open, onOpenChange, alumnoId, onSubmitted, onPausaAccepted }: Props) {
  const [step, setStep] = useState<1 | 2 | "pausa">(1);
  // Alternativa opcional: solo lectura. Si no carga o no es elegible, la baja sigue igual que siempre.
  const { oferta: pausa } = usePausaAlternativa(alumnoId, open);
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
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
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
                <li>Mientras revisamos tu solicitud, conservás el acceso y podés cancelarla.</li>
                <li>Al aprobarla, frenamos la renovación. Si tu plan está pago o bonificado, mantenés tu grupo, la comunidad y los entrenamientos hasta el último día cubierto inclusive. La baja rige desde el día siguiente.</li>
                <li>Sin un período cubierto, la baja rige al aprobarse.</li>
                <li>Se conservan tu historial y los saldos pendientes. Enviar la solicitud no genera cobros.</li>
              </ul>
              {pausa && <PausaAlternativaAviso oferta={pausa} onPausar={() => setStep("pausa")} />}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => handleClose(false)}>Cancelar</Button>
              <Button onClick={() => setStep(2)}>{pausa ? "Seguir con la baja" : "Continuar"}</Button>
            </DialogFooter>
          </>
        ) : step === "pausa" && pausa ? (
          <>
            <DialogHeader>
              <DialogTitle>Pausar un mes</DialogTitle>
              <DialogDescription>Revisá las condiciones antes de aceptar. No se registra ninguna baja.</DialogDescription>
            </DialogHeader>
            <PausaAlternativaPanel alumnoId={alumnoId} oferta={pausa} onBack={() => setStep(1)} onAccepted={onPausaAccepted} />
          </>
        ) : step === "pausa" ? (
          <>
            <DialogHeader>
              <DialogTitle>Pausar un mes</DialogTitle>
              <DialogDescription>La pausa ya no está disponible. No se hizo ningún cambio.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep(1)}>Atrás</Button>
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
