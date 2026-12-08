import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  BENEFIT_ADMIN_STATE_LABEL, EMPTY_BENEFIT_DRAFT, benefitAdminState, cleanDraftCodes, formatBenefitDate,
  validateBenefitDraft, type RaceBenefitDraft, type RaceBenefitStatus,
} from "@/lib/raceBenefits";

interface Row {
  id: string; event_id: string | null; race_name: string; description: string | null; discount_label: string;
  valid_from: string; valid_until: string; registration_url: string | null; image_url: string | null; status: RaceBenefitStatus;
  race_benefit_codes: { distance_label: string | null; code: string; position: number }[];
}

const toDraft = (r: Row): RaceBenefitDraft => ({
  id: r.id, race_name: r.race_name, description: r.description ?? "", discount_label: r.discount_label,
  valid_from: r.valid_from, valid_until: r.valid_until, registration_url: r.registration_url ?? "", image_url: r.image_url ?? "",
  event_id: r.event_id ?? "", status: r.status,
  codes: [...r.race_benefit_codes].sort((a, b) => a.position - b.position).map((c) => ({ distance_label: c.distance_label ?? "", code: c.code })),
});

/** Administración de cupones de carreras/eventos externos. La autorización real la aplica el servidor (rol admin). */
export default function RaceBenefitsAdmin() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<RaceBenefitDraft | null>(null);
  const [toDelete, setToDelete] = useState<Row | null>(null);

  const list = useQuery({
    queryKey: ["race-benefits-admin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("race_benefits")
        .select("id,event_id,race_name,description,discount_label,valid_from,valid_until,registration_url,image_url,status,race_benefit_codes(distance_label,code,position)")
        .order("valid_until", { ascending: false });
      if (error) throw error;
      return data as unknown as Row[];
    },
  });

  const events = useQuery({
    queryKey: ["race-benefits-admin-events"],
    queryFn: async () => {
      const { data, error } = await supabase.from("events").select("id,title,date").order("date", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["race-benefits-admin"] });
    qc.invalidateQueries({ queryKey: ["my-race-benefits"] });
  };

  const save = useMutation({
    mutationFn: async ({ d, status }: { d: RaceBenefitDraft; status: RaceBenefitStatus }) => {
      const { error } = await supabase.rpc("admin_save_race_benefit", {
        p_id: d.id ?? null,
        p_data: {
          race_name: d.race_name, description: d.description, discount_label: d.discount_label, valid_from: d.valid_from,
          valid_until: d.valid_until, registration_url: d.registration_url, image_url: d.image_url, event_id: d.event_id, status,
        },
        p_codes: cleanDraftCodes(d.codes),
      } as any);
      if (error) throw error;
    },
    onSuccess: (_d, v) => { toast.success(v.status === "activo" ? "Beneficio activado" : "Borrador guardado"); setDraft(null); refresh(); },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo guardar"),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("race_benefits").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Beneficio eliminado"); setToDelete(null); refresh(); },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo eliminar"),
  });

  const submit = (status: RaceBenefitStatus) => {
    if (!draft) return;
    const err = validateBenefitDraft(draft, status);
    if (err) return toast.error(err);
    save.mutate({ d: draft, status });
  };
  const set = <K extends keyof RaceBenefitDraft>(k: K, v: RaceBenefitDraft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setCode = (i: number, k: "distance_label" | "code", v: string) =>
    setDraft((d) => (d ? { ...d, codes: d.codes.map((c, j) => (j === i ? { ...c, [k]: v } : c)) } : d));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-sm text-muted-foreground max-w-2xl space-y-1">
          <p>Códigos de descuento para carreras y eventos externos. Los alumnos los ven en «Mis beneficios y cupones» solo si el beneficio está activo y dentro de su vigencia (fecha de Argentina).</p>
          <p>Quién los ve: alumnos con una suscripción vigente y paga a un plan que tenga marcado «Beneficios» en Planes y precios. No es un descuento sobre mensualidades ni sobre pagos de la app.</p>
        </div>
        <Button size="sm" onClick={() => setDraft({ ...EMPTY_BENEFIT_DRAFT, codes: [{ distance_label: "", code: "" }] })}>Nuevo beneficio</Button>
      </div>

      {draft && (
        <form className="rounded-xl border border-border p-4 space-y-4" onSubmit={(e) => { e.preventDefault(); submit(draft.status); }} aria-label="Beneficio">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label htmlFor="rb-name">Carrera o evento</Label><Input id="rb-name" maxLength={160} value={draft.race_name} onChange={(e) => set("race_name", e.target.value)} /></div>
            <div><Label htmlFor="rb-discount">Descuento</Label><Input id="rb-discount" maxLength={120} placeholder="Ej: 15% OFF" value={draft.discount_label} onChange={(e) => set("discount_label", e.target.value)} /></div>
            <div><Label htmlFor="rb-event">Evento de la app (opcional)</Label>
              <select id="rb-event" className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={draft.event_id} onChange={(e) => set("event_id", e.target.value)}>
                <option value="">Sin vincular</option>
                {(events.data ?? []).map((ev: any) => <option key={ev.id} value={ev.id}>{ev.title} · {formatBenefitDate(ev.date)}</option>)}
              </select></div>
            <div><Label htmlFor="rb-from">Vigente desde</Label><Input id="rb-from" type="date" value={draft.valid_from} onChange={(e) => set("valid_from", e.target.value)} /></div>
            <div><Label htmlFor="rb-until">Vigente hasta (inclusive)</Label><Input id="rb-until" type="date" value={draft.valid_until} onChange={(e) => set("valid_until", e.target.value)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="rb-url">Enlace de inscripción (https)</Label><Input id="rb-url" inputMode="url" maxLength={500} placeholder="https://…" value={draft.registration_url} onChange={(e) => set("registration_url", e.target.value)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="rb-img">Imagen (enlace https, opcional)</Label><Input id="rb-img" inputMode="url" maxLength={500} placeholder="https://…" value={draft.image_url} onChange={(e) => set("image_url", e.target.value)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="rb-desc">Descripción (opcional)</Label><Textarea id="rb-desc" maxLength={2000} value={draft.description} onChange={(e) => set("description", e.target.value)} /></div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Códigos</legend>
            <p className="text-xs text-muted-foreground">Uno por distancia, o uno solo sin distancia si aplica a todas.</p>
            {draft.codes.map((c, i) => (
              <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="sm:w-40"><Label htmlFor={`rb-dist-${i}`}>Distancia {i + 1}</Label><Input id={`rb-dist-${i}`} maxLength={80} placeholder="Ej: 100 km" value={c.distance_label} onChange={(e) => setCode(i, "distance_label", e.target.value)} /></div>
                <div className="flex-1"><Label htmlFor={`rb-code-${i}`}>Código {i + 1}</Label><Input id={`rb-code-${i}`} maxLength={80} className="font-mono" autoComplete="off" value={c.code} onChange={(e) => setCode(i, "code", e.target.value)} /></div>
                <Button type="button" variant="ghost" size="icon" aria-label={`Quitar código ${i + 1}`} disabled={draft.codes.length === 1} onClick={() => setDraft((d) => (d ? { ...d, codes: d.codes.filter((_, j) => j !== i) } : d))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={draft.codes.length >= 30} onClick={() => setDraft((d) => (d ? { ...d, codes: [...d.codes, { distance_label: "", code: "" }] } : d))}><Plus className="h-4 w-4" />Agregar código</Button>
          </fieldset>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={save.isPending} onClick={() => submit("borrador")}>Guardar como borrador</Button>
            <Button type="button" size="sm" disabled={save.isPending} onClick={() => submit("activo")}>Guardar y activar</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button>
          </div>
        </form>
      )}

      {list.isLoading ? <p role="status" className="text-sm text-muted-foreground">Cargando…</p>
        : list.isError ? <p role="alert" className="text-sm text-destructive">No se pudieron cargar los beneficios.</p>
        : (list.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay beneficios cargados.</p>
        : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {(list.data ?? []).map((r) => {
              const state = benefitAdminState(r);
              return (
                <li key={r.id} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
                  <div className="min-w-0">
                    <p className="font-medium break-words">{r.race_name} <span className="text-muted-foreground font-normal">· {r.discount_label}</span></p>
                    <p className="text-xs text-muted-foreground">{formatBenefitDate(r.valid_from)} al {formatBenefitDate(r.valid_until)} · {r.race_benefit_codes.length} {r.race_benefit_codes.length === 1 ? "código" : "códigos"}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    <Badge variant={state === "vigente" ? "default" : "secondary"}>{BENEFIT_ADMIN_STATE_LABEL[state]}</Badge>
                    <Button size="sm" variant="outline" onClick={() => setDraft(toDraft(r))}>Editar</Button>
                    <Button size="sm" variant="ghost" onClick={() => setToDelete(r)}>Eliminar</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este beneficio?</AlertDialogTitle>
            <AlertDialogDescription>Se elimina «{toDelete?.race_name}» con sus códigos. Si solo querés ocultarlo, guardalo como borrador.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} onClick={(e) => { e.preventDefault(); if (toDelete) remove.mutate(toDelete.id); }}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
