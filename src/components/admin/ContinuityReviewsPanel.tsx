import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice } from "@/lib/currency";
import { CONTINUITY_ESTADO_LABEL, CONTINUITY_MOTIVOS } from "@/lib/continuityReview";

interface Row { id: string; alumno_nombre: string; estado: string; meses_impagos: number; monto_pendiente: number; periodos: string[];
  student_motivo: string | null; student_comentario: string | null; admin_decision: string | null; admin_motivo: string | null }

const mesLabel = (iso: string) => { const [y, m] = iso.split("-"); return `${m}/${y}`; };

/** Revisión humana de continuidad (3+ meses impagos). Nunca cancela ni modifica deuda. */
export default function ContinuityReviewsPanel() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin-continuity-reviews"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_continuity_reviews" as any);
      if (error) throw error;
      return (data as unknown as Row[]) ?? [];
    },
    retry: false,
  });
  const [edit, setEdit] = useState<{ id: string; estado: string; decision: string; motivo: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (q.isError) return <p className="text-xs text-muted-foreground">Revisión de continuidad todavía no disponible.</p>;
  if (q.isPending) return <p className="text-xs text-muted-foreground">Cargando revisión de continuidad…</p>;

  const save = async () => {
    if (!edit) return;
    const { error } = await supabase.rpc("admin_record_continuity_decision" as any, { _case_id: edit.id, _estado: edit.estado, _decision: edit.decision, _motivo: edit.motivo });
    if (error) return setErr("No se pudo guardar. Revisá que el motivo tenga al menos 5 caracteres y, si es decisión, que esté completa.");
    setEdit(null); setErr(null);
    qc.invalidateQueries({ queryKey: ["admin-continuity-reviews"] });
  };

  return (
    <section className="space-y-3">
      <h3 className="font-heading uppercase tracking-wider text-sm">Revisar continuidad (3+ meses impagos)</h3>
      {q.data.length === 0 && <p className="text-xs text-muted-foreground">No hay casos.</p>}
      {q.data.map((r) => (
        <div key={r.id} className="rounded-lg border border-border p-3 text-sm space-y-1">
          <div className="flex justify-between gap-2"><strong>{r.alumno_nombre}</strong><span className="text-xs">{CONTINUITY_ESTADO_LABEL[r.estado] ?? r.estado}</span></div>
          <p>{r.meses_impagos} meses · {formatPrice(r.monto_pendiente, "ARS")} · {r.periodos.map(mesLabel).join(", ")}</p>
          <p className="text-xs text-muted-foreground">
            {r.student_motivo ? `Alumno: ${CONTINUITY_MOTIVOS.find((m) => m.key === r.student_motivo)?.label}${r.student_comentario ? ` — ${r.student_comentario}` : ""}` : "El alumno todavía no envió explicación."}
          </p>
          {r.admin_decision && <p className="text-xs">Decisión: {r.admin_decision} ({r.admin_motivo})</p>}
          {r.estado !== "decidido" && (edit?.id === r.id ? (
            <div className="space-y-2 pt-2">
              <select aria-label="Estado" className="w-full rounded-md border border-input bg-background h-9 px-2" value={edit.estado} onChange={(e) => setEdit({ ...edit, estado: e.target.value })}>
                <option value="en_evaluacion">En evaluación</option><option value="decidido">Registrar decisión</option>
              </select>
              {edit.estado === "decidido" && <input aria-label="Decisión" className="w-full rounded-md border border-input bg-background h-9 px-2" placeholder="Ej.: plan de pagos acordado" value={edit.decision} onChange={(e) => setEdit({ ...edit, decision: e.target.value })} />}
              <input aria-label="Motivo" className="w-full rounded-md border border-input bg-background h-9 px-2" placeholder="Motivo (obligatorio)" value={edit.motivo} onChange={(e) => setEdit({ ...edit, motivo: e.target.value })} />
              {err && <p role="alert" className="text-xs text-destructive">{err}</p>}
              <p className="text-xs text-muted-foreground">Registrar una decisión no cancela planes ni modifica la deuda.</p>
              <div className="flex gap-2"><Button size="sm" onClick={save}>Guardar</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button></div>
            </div>
          ) : <Button size="sm" variant="outline" onClick={() => setEdit({ id: r.id, estado: "en_evaluacion", decision: "", motivo: "" })}>Evaluar</Button>)}
        </div>
      ))}
    </section>
  );
}
