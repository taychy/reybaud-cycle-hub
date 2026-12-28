import GroupBenefitEditor from "@/components/admin/GroupBenefitEditor";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Ticket, Trash2 } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  BENEFIT_ADMIN_STATE_LABEL, EMPTY_EVENT_BENEFIT_DRAFT, OPEN_ENDED_UNTIL, isOpenEndedBenefit, benefitAdminState, cleanDraftCodes, isSafeHttpsUrl,
  validateEventBenefitDraft, type EventBenefitAccessMode, type EventBenefitDraft, type EventBenefitStatus,
} from "@/lib/eventBenefits";

interface Props {
  /** Carrera ya guardada. Sin id no se pueden cargar beneficios. */
  eventId?: string;
  /** Tipo guardado del evento (los beneficios son solo para carreras). */
  savedType?: string;
  /** Tipo elegido ahora en el formulario (puede no estar guardado todavía). */
  currentType: string;
  /** «Link de inscripción» ya guardado en la carrera. */
  savedRegistrationUrl?: string | null;
}

interface Row {
  id: string; discount_label: string; conditions: string | null; valid_from: string; valid_until: string;
  registration_url_override: string | null; status: EventBenefitStatus; access_mode: EventBenefitAccessMode;
  event_benefit_codes: { distance_label: string | null; code: string; position: number }[];
}

const toDraft = (r: Row): EventBenefitDraft => ({
  discount_label: r.discount_label, conditions: r.conditions ?? "", valid_from: r.valid_from, valid_until: r.valid_until,
  registration_url_override: r.registration_url_override ?? "", status: r.status, access_mode: r.access_mode === "token_alumno" ? "token_alumno" : "codigo",
  codes: r.event_benefit_codes.length
    ? [...r.event_benefit_codes].sort((a, b) => a.position - b.position).map((c) => ({ distance_label: c.distance_label ?? "", code: c.code }))
    : [{ distance_label: "", code: "" }],
});

/**
 * Apartado «Beneficios» dentro de la edición de una carrera. Guarda solo los datos del cupón:
 * título, fecha, imagen y link de inscripción se toman siempre del evento. La autorización real es del servidor (rol admin).
 */
export default function EventBenefitsEditor({ eventId, savedType, currentType, savedRegistrationUrl }: Props) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<EventBenefitDraft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ready = !!eventId && savedType === "carrera";

  const q = useQuery({
    queryKey: ["event-benefit-admin", eventId],
    enabled: ready,
    queryFn: async () => {
      const { data, error } = await supabase.from("event_benefits")
        .select("id,discount_label,conditions,valid_from,valid_until,registration_url_override,status,access_mode,event_benefit_codes(distance_label,code,position)")
        .eq("event_id", eventId!)
        .maybeSingle();
      if (error) throw error;
      return (data as unknown as Row | null) ?? null;
    },
  });

  useEffect(() => { if (q.isSuccess) setDraft(q.data ? toDraft(q.data) : null); }, [q.isSuccess, q.data]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["event-benefit-admin", eventId] });
    qc.invalidateQueries({ queryKey: ["my-event-benefits"] });
  };

  const save = useMutation({
    mutationFn: async ({ d, status }: { d: EventBenefitDraft; status: EventBenefitStatus }) => {
      const { error } = await supabase.rpc("admin_save_event_benefit", {
        p_event_id: eventId!,
        p_data: { discount_label: d.discount_label, conditions: d.conditions, valid_from: d.valid_from, valid_until: d.valid_until, registration_url_override: d.registration_url_override, status, access_mode: d.access_mode },
        p_codes: d.access_mode === "token_alumno" ? [] : cleanDraftCodes(d.codes).map(c => ({ ...c })),
      });
      if (error) throw error;
    },
    onSuccess: (_r, v) => { toast.success(v.status === "activo" ? "Beneficio activado" : "Beneficio guardado como borrador"); refresh(); },
    onError: (e: Error) => toast.error(e?.message ?? "No se pudo guardar el beneficio"),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("event_benefits").delete().eq("event_id", eventId!);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Beneficio eliminado"); setConfirmDelete(false); setDraft(null); refresh(); },
    onError: (e: Error) => toast.error(e?.message ?? "No se pudo eliminar"),
  });

  if (currentType !== "carrera" && savedType !== "carrera") return null;

  const submit = (status: EventBenefitStatus) => {
    if (!draft) return;
    const err = validateEventBenefitDraft(draft, status, savedRegistrationUrl);
    if (err) return toast.error(err);
    save.mutate({ d: draft, status });
  };
  const set = <K extends keyof EventBenefitDraft>(k: K, v: EventBenefitDraft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setCode = (i: number, k: "distance_label" | "code", v: string) =>
    setDraft((d) => (d ? { ...d, codes: d.codes.map((c, j) => (j === i ? { ...c, [k]: v } : c)) } : d));
  const eventLinkOk = isSafeHttpsUrl((savedRegistrationUrl ?? "").trim());
  const state = q.data ? benefitAdminState(q.data) : null;

  return (
    <fieldset className="space-y-3 p-4 rounded-lg border border-border/50 bg-card/30" aria-label="Beneficios">
      <legend className="px-2 text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-2">
        <Ticket className="w-3.5 h-3.5" /> Beneficios
      </legend>

      {!ready ? (
        <p className="text-sm text-muted-foreground">Guardá el evento como carrera para poder cargar sus beneficios.</p>
      ) : q.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">Cargando…</p>
      ) : q.isError ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-destructive">No se pudo cargar el beneficio de esta carrera.</p>
          <Button type="button" size="sm" variant="outline" onClick={() => q.refetch()}>Reintentar</Button>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Podés ofrecer un cupón, un beneficio colectivo o ambos. Los alumnos con acceso a Beneficios los ven durante su vigencia si la carrera está publicada y visible.
          </p>

          {!draft ? (
            <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => setDraft({ ...EMPTY_EVENT_BENEFIT_DRAFT, codes: [{ distance_label: "", code: "" }] })}>
              <Plus className="h-4 w-4" />Agregar cupón o credencial
            </Button>
          ) : (
            <div className="space-y-4">
              {state && <Badge variant={state === "vigente" ? "default" : "secondary"}>{BENEFIT_ADMIN_STATE_LABEL[state]}</Badge>}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5"><Label htmlFor="eb-discount">Descuento o título</Label><Input id="eb-discount" maxLength={120} placeholder="Ej: 15% OFF" value={draft.discount_label} onChange={(e) => set("discount_label", e.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="eb-from">Vigente desde</Label><Input id="eb-from" type="date" value={draft.valid_from} onChange={(e) => set("valid_from", e.target.value)} /></div>
                <div className="space-y-1.5">
                  <Label htmlFor="eb-until">Vigente hasta (inclusive)</Label>
                  {isOpenEndedBenefit(draft.valid_until)
                    ? <p id="eb-until" className="flex h-10 items-center rounded-md border border-input px-3 text-sm text-muted-foreground">Sin vencimiento</p>
                    : <Input id="eb-until" type="date" value={draft.valid_until} onChange={(e) => set("valid_until", e.target.value)} />}
                  <div className="flex items-center gap-2">
                    <Checkbox id="eb-open" checked={isOpenEndedBenefit(draft.valid_until)} onCheckedChange={(v) => set("valid_until", v === true ? OPEN_ENDED_UNTIL : "")} />
                    <Label htmlFor="eb-open" className="text-xs font-normal text-muted-foreground">Sin vencimiento (visible hasta que lo des de baja)</Label>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-md border border-border/60 p-3">
                <Checkbox id="eb-token" className="mt-0.5" checked={draft.access_mode === "token_alumno"} onCheckedChange={(v) => set("access_mode", v === true ? "token_alumno" : "codigo")} />
                <div className="space-y-1">
                  <Label htmlFor="eb-token">Sin código compartido: mostrar token de alumno activo</Label>
                  <p className="text-xs text-muted-foreground">
                    El alumno genera en su app un código individual que dura 10 minutos, con un QR para mostrar en el comercio. Solo acredita que es alumno activo:
                    no descuenta usos ni acredita la inscripción a la carrera. Administración no puede generar tokens.
                  </p>
                </div>
              </div>

              {draft.access_mode === "codigo" && <div className="space-y-2">
                <p className="text-sm font-medium">Códigos</p>
                <p className="text-xs text-muted-foreground">Uno por distancia, o uno solo sin distancia si aplica a todas. Sin espacios.</p>
                {draft.codes.map((c, i) => (
                  <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="sm:w-40 space-y-1.5"><Label htmlFor={`eb-dist-${i}`}>Distancia {i + 1}</Label><Input id={`eb-dist-${i}`} maxLength={80} placeholder="Ej: 100 km" value={c.distance_label} onChange={(e) => setCode(i, "distance_label", e.target.value)} /></div>
                    <div className="flex-1 space-y-1.5"><Label htmlFor={`eb-code-${i}`}>Código {i + 1}</Label><Input id={`eb-code-${i}`} maxLength={80} className="font-mono" autoComplete="off" autoCapitalize="off" spellCheck={false} value={c.code} onChange={(e) => setCode(i, "code", e.target.value)} /></div>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Quitar código ${i + 1}`} disabled={draft.codes.length === 1} onClick={() => setDraft((d) => (d ? { ...d, codes: d.codes.filter((_, j) => j !== i) } : d))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={draft.codes.length >= 30} onClick={() => setDraft((d) => (d ? { ...d, codes: [...d.codes, { distance_label: "", code: "" }] } : d))}><Plus className="h-4 w-4" />Agregar código</Button>
              </div>}

              <div className="space-y-1.5"><Label htmlFor="eb-cond">Condiciones del beneficio (opcional)</Label><Textarea id="eb-cond" maxLength={1000} rows={draft.access_mode === "token_alumno" ? 8 : 2} placeholder="Ej: válido para categoría general, cupos limitados." value={draft.conditions} onChange={(e) => set("conditions", e.target.value)} /></div>

              {draft.access_mode === "codigo" && <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  {eventLinkOk
                    ? <>El botón «Ir a la inscripción» usa el link de esta carrera: <span className="break-all font-mono">{savedRegistrationUrl}</span></>
                    : "Esta carrera no tiene guardado un «Link de inscripción» https. Cargalo en los datos de la carrera y guardá, o indicá un enlace alternativo acá."}
                </p>
                <Label htmlFor="eb-url">Enlace alternativo de inscripción (solo si el cupón usa otra página)</Label>
                <Input id="eb-url" inputMode="url" maxLength={500} placeholder="https://…" value={draft.registration_url_override} onChange={(e) => set("registration_url_override", e.target.value)} />
              </div>}

              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={save.isPending} onClick={() => submit("borrador")}>Guardar beneficio como borrador</Button>
                <Button type="button" size="sm" disabled={save.isPending} onClick={() => submit("activo")}>Guardar y activar beneficio</Button>
                {q.data
                  ? <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>Eliminar beneficio</Button>
                  : <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button>}
              </div>
            </div>
          )}
        </>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el beneficio de esta carrera?</AlertDialogTitle>
            <AlertDialogDescription>Se eliminan el cupón y sus códigos. La carrera no se modifica. Si solo querés ocultarlo, guardalo como borrador.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} onClick={(e) => { e.preventDefault(); remove.mutate(); }}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {ready && <GroupBenefitEditor eventId={eventId!} disabled={currentType !== "carrera"} />}
    </fieldset>
  );
}
