import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { CONTINUITY_MESSAGE, CONTINUITY_MOTIVOS, fetchMyContinuityNotice, validateExplanation } from "@/lib/continuityReview";

export default function StudentContinuityNotice() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["my-continuity-notice"], queryFn: fetchMyContinuityNotice, staleTime: 300_000 });
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [comentario, setComentario] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  if (!data) return null;

  const send = async () => {
    const err = validateExplanation(motivo, comentario);
    if (err) return setMsg(err);
    setSending(true);
    const { error } = await supabase.rpc("submit_continuity_explanation" as any, { _motivo: motivo, _comentario: comentario });
    setSending(false);
    if (error) return setMsg("No pudimos enviarlo. Probá de nuevo en un rato.");
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["my-continuity-notice"] });
  };

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
      <p className="text-sm text-foreground">{CONTINUITY_MESSAGE}</p>
      <div className="flex flex-col sm:flex-row gap-2">
        <Button variant="gold" size="sm" onClick={() => navigate("/alumno/pagos")}>Pagar deuda</Button>
        {data.explicado ? (
          <p className="text-xs text-muted-foreground self-center">Gracias, recibimos tu mensaje. Administración lo va a revisar.</p>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setOpen((v) => !v)}>Contarnos tu situación</Button>
        )}
      </div>
      {open && !data.explicado && (
        <div className="space-y-2">
          <label className="text-xs text-muted-foreground" htmlFor="cont-motivo">Motivo</label>
          <select id="cont-motivo" className="w-full rounded-md border border-input bg-background px-3 h-10 text-sm" value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">Elegí una opción</option>
            {CONTINUITY_MOTIVOS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
          <label className="text-xs text-muted-foreground" htmlFor="cont-comentario">Comentario (opcional)</label>
          <textarea id="cont-comentario" maxLength={500} rows={3} className="w-full rounded-md border border-input bg-background p-2 text-sm" value={comentario} onChange={(e) => setComentario(e.target.value)} />
          {msg && <p role="alert" className="text-xs text-destructive">{msg}</p>}
          <Button size="sm" disabled={sending} onClick={send}>Enviar</Button>
        </div>
      )}
    </div>
  );
}
