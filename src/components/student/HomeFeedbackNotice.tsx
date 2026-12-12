import { useEffect, useState } from "react";
import { MessageSquare } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CoachFeedbackCard, type FeedbackRecord } from "@/components/progress/CoachFeedbackCard";
import { useToast } from "@/hooks/use-toast";

const WINDOW_MS = 72 * 60 * 60 * 1000;
type Pending = FeedbackRecord & { sentAt: string };

// The migration grants access only to the recipient and only to acknowledge
// their own receipt. No subscription permission is consulted here.
const db = supabase as any;

export default function HomeFeedbackNotice({ alumnoId, readOnly = false }: { alumnoId: string; readOnly?: boolean }) {
  const [pending, setPending] = useState<Pending[]>([]);
  const [opened, setOpened] = useState<Pending | null>(null);
  const [now, setNow] = useState(Date.now());
  const [acknowledging, setAcknowledging] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    let cancelled = false;
    setPending([]);
    setOpened(null);
    const load = async () => {
      const { data, error } = await db.from("coach_feedback_delivery")
        .select("feedback_id,sent_at,feedback_coach(id,fecha,comentario,tipo,coach_id,coach_id_secundario)")
        .eq("alumno_id", alumnoId)
        .is("read_at", null)
        .gt("sent_at", new Date(Date.now() - WINDOW_MS).toISOString())
        .order("sent_at", { ascending: false });
      if (cancelled || error) return;
      const { data: coaches } = await supabase.rpc("get_coaches_public" as any);
      if (cancelled) return;
      const names = new Map(((coaches as any[]) || []).map(c => [c.id, c.nombre]));
      const records: Pending[] = (data || []).flatMap((row: any) => {
        const f = row.feedback_coach;
        if (!f) return [];
        const name = [names.get(f.coach_id), names.get(f.coach_id_secundario)].filter(Boolean).join(" y ");
        return [{ id: f.id, fecha: f.fecha, comentario: f.comentario, tipo: f.tipo || "general", coach: name ? { nombre: name } : null, sentAt: row.sent_at }];
      });
      setPending(records);
      setNow(Date.now());
    };
    void load();
    const refresh = window.setInterval(() => void load(), 60_000);
    const onFocus = () => { setNow(Date.now()); void load(); };
    window.addEventListener("focus", onFocus);
    return () => { cancelled = true; clearInterval(refresh); window.removeEventListener("focus", onFocus); };
  }, [alumnoId]);

  useEffect(() => {
    const next = Math.min(...pending.map(f => Date.parse(f.sentAt) + WINDOW_MS).filter(t => t > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [pending, now]);

  const visible = pending.filter(f => Date.parse(f.sentAt) + WINDOW_MS > now);
  const openFeedback = async (feedback: Pending) => {
    if (Date.parse(feedback.sentAt) + WINDOW_MS <= Date.now()) {
      setNow(Date.now());
      return;
    }
    setOpened(feedback);
    if (readOnly) return; // Admin preview must never mark a student's feedback as read.
    setAcknowledging(true);
    const { error } = await db.from("coach_feedback_delivery")
      .update({ read_at: new Date().toISOString() })
      .eq("feedback_id", feedback.id)
      .eq("alumno_id", alumnoId)
      .is("read_at", null);
    setAcknowledging(false);
    if (error) {
      toast({ title: "No se pudo registrar la lectura", description: "Podés volver a abrir la devolución.", variant: "destructive" });
      return;
    }
    setPending(items => items.filter(f => f.id !== feedback.id));
  };

  return <>
    {visible.map(f => (
      <div key={f.id} className="rounded-xl border border-primary/40 bg-primary/5 p-4 space-y-3">
        <div className="flex items-start gap-3">
          <MessageSquare className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-primary">Nueva devolución</p>
            <p className="font-semibold text-foreground">Tu profesor te dejó un feedback</p>
            <p className="text-xs text-muted-foreground">{f.coach?.nombre || "Entrenador"} · Disponible durante 72 horas desde el envío del mail.</p>
          </div>
        </div>
        <Button className="w-full" disabled={acknowledging} onClick={() => void openFeedback(f)}>Ver mi devolución</Button>
      </div>
    ))}
    <Dialog open={!!opened} onOpenChange={open => { if (!open) setOpened(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogTitle>Mi devolución</DialogTitle>
        <DialogDescription>Feedback de tu profesor</DialogDescription>
        {opened && <CoachFeedbackCard feedback={[opened]} />}
        <Button variant="outline" onClick={() => setOpened(null)}>Cerrar</Button>
      </DialogContent>
    </Dialog>
  </>;
}
