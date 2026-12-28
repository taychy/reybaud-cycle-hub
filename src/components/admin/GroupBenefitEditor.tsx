import { useState } from "react";
import { ChevronDown, Download, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useGroupAdmin } from "@/hooks/useGroupBenefits";
import { BENEFIT_ADMIN_STATE_LABEL, benefitAdminState, todayInArgentina } from "@/lib/eventBenefits";
import { groupProgress, type GroupAdminData, type GroupEntry, type GroupRules } from "@/lib/groupBenefits";

interface Props { eventId: string; disabled?: boolean }

const fields = [
  ["paid_per_block", "Inscripciones pagas por grupo", 1, 10000],
  ["spots_per_block", "Liberados por grupo", 1, 100],
  ["staff_reserved", "Primeros cupos para profes", 0, 10000],
  ["granted", "Total otorgado por la organización", 0, 10000],
] as const;

function newRules(date: string | null): GroupRules {
  return {
    status: "borrador", valid_from: todayInArgentina(), valid_until: date ?? "",
    paid_per_block: NaN, spots_per_block: 1, staff_reserved: 1, granted: 0,
    conditions: "", draw_open: false, version: 0,
  };
}

function rulesError(r: GroupRules, validated: number) {
  if (!r.valid_from || !r.valid_until || r.valid_until < r.valid_from) return "Revisá la fecha de inicio y la de cierre.";
  for (const [key, label, min, max] of fields) {
    if (!Number.isInteger(r[key]) || r[key] < min || r[key] > max) return `${label} debe ser un número entero entre ${min} y ${max}.`;
  }
  const { earned, draw } = groupProgress(r, validated);
  if (r.granted > earned) return `Con las inscripciones validadas se pueden obtener hasta ${earned} cupos.`;
  if (r.draw_open && draw < 1) return "Para abrir el sorteo hace falta al menos un cupo confirmado para la comunidad.";
  return null;
}

const entryLabels = { pendiente: "Por validar", validada: "Validada", rechazada: "Rechazada" };

function Roster({ data, busy, review, refresh }: {
  data: GroupAdminData;
  busy: boolean;
  review: (entry: GroupEntry, status: keyof typeof entryLabels) => void;
  refresh: () => Promise<GroupAdminData>;
}) {
  const [includePending, setIncludePending] = useState(false);
  const [includeEmail, setIncludeEmail] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [filter, setFilter] = useState("");
  const registrations = data.entries.filter((e) => e.status !== "sorteo");
  const draw = data.entries.filter((e) => e.status === "sorteo");
  const pending = registrations.filter((e) => e.status === "pendiente").length;
  const validated = registrations.filter((e) => e.status === "validada").length;
  const rejected = registrations.length - pending - validated;
  const count = validated + (includePending ? pending : 0);
  const rows = registrations.filter((e) => !filter || e.status === filter);
  const disabled = busy || exporting;
  const download = async () => {
    setExporting(true);
    try {
      // Always use a fresh, authorized snapshot. Never fall back to stale rows on a failed refresh.
      const { downloadGroupBenefitReport } = await import("@/lib/groupBenefitReport");
      const fresh = await refresh();
      await downloadGroupBenefitReport(fresh, { includePending: pending > 0 && includePending, includeEmail });
      setIncludeEmail(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo descargar el listado. Volvé a intentarlo.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-heading text-lg">Inscripciones a la carrera</h4>
        <Button type="button" variant="outline" size="sm" disabled={disabled}
          onClick={() => refresh().catch(() => toast.error("No se pudo actualizar el listado."))}>
          <RefreshCw aria-hidden />Actualizar
        </Button>
      </div>
      <p className="text-sm">{validated} {validated === 1 ? "validada" : "validadas"} · {pending} por validar · {rejected} {rejected === 1 ? "rechazada" : "rechazadas"}</p>
      {registrations.length > 0 ? (
        <>
          <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Filtrar inscripciones" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Todos los estados</option>
            {Object.entries(entryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <ul aria-label="Inscripciones informadas" className="max-h-80 divide-y divide-border overflow-y-auto">
            {rows.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0 break-words">
                  <p className="font-medium">{e.nombre} {e.apellido}</p>
                  <p className="text-xs text-muted-foreground">{[e.distance, e.reference && `Ref. ${e.reference}`, e.email].filter(Boolean).join(" · ")}</p>
                  <span className="text-xs">{entryLabels[e.status]}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {e.status === "pendiente" ? <>
                    <Button type="button" size="sm" disabled={disabled} onClick={() => review(e, "validada")}>Validar</Button>
                    <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => review(e, "rechazada")}>Rechazar</Button>
                  </> : (
                    <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => review(e, "pendiente")}>Volver a revisar</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {!rows.length && <p className="text-sm text-muted-foreground">No hay inscripciones en este estado.</p>}
        </>
      ) : <p className="text-sm text-muted-foreground">Todavía no se informaron inscripciones.</p>}

      <div className="space-y-2 rounded-lg border p-3">
        <h4 className="text-sm font-medium">Reporte para la organización</h4>
        <p className="text-xs text-muted-foreground">Incluye todas las validadas, independientemente del filtro. Excluye las rechazadas y el sorteo. Descargalo para revisarlo antes de enviarlo.</p>
        {pending > 0 && <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox checked={includePending} disabled={disabled} onCheckedChange={(v) => setIncludePending(v === true)} />
          Incluir pendientes sin sumarlas al cálculo
        </Label>}
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox checked={includeEmail} disabled={disabled} onCheckedChange={(v) => setIncludeEmail(v === true)} />
          Agregar correos autorizados si la organización los necesita
        </Label>
        <Button type="button" variant="outline" className="w-full" disabled={!count || disabled} onClick={download}>
          <Download aria-hidden />{exporting ? "Preparando…" : `Descargar Excel (${count})`}
        </Button>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Participantes del sorteo ({draw.length})</summary>
        <ul className="mt-2 max-h-52 divide-y divide-border overflow-y-auto">
          {draw.map((e) => <li className="break-words py-2" key={e.id}>{e.nombre} {e.apellido}</li>)}
        </ul>
      </details>
    </div>
  );
}

export default function GroupBenefitEditor(props: Props) {
  return <RaceGroupPanel key={props.eventId} {...props} />;
}

function RaceGroupPanel({ eventId, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<GroupRules | null>(null);
  const { query, mutation } = useGroupAdmin(eventId, open && !disabled);
  const data = query.data;
  const saved = data?.rules;
  const rules = draft ?? saved ?? newRules(data?.event_date);
  const busy = disabled || mutation.isPending || query.isFetching;
  const validated = data?.entries.filter((e) => e.status === "validada").length ?? 0;
  const progress = saved && groupProgress(saved, validated);
  const set = (patch: Partial<GroupRules>) => setDraft({ ...rules, ...patch });
  const stale = draft && draft.version !== (saved?.version ?? 0);
  const save = (status: GroupRules["status"]) => {
    const next = { ...rules, status, draw_open: status === "activo" && rules.draw_open, conditions: rules.conditions.trim() };
    const error = rulesError(next, validated);
    if (error) return toast.error(error);
    mutation.mutate({ action: "save", rules: next }, { onSuccess: () => {
      setDraft(null);
      toast.success(status === "activo" ? "Beneficio colectivo guardado" : "Borrador guardado");
    } });
  };
  const refresh = async () => {
    const result = await query.refetch({ throwOnError: true });
    if (result.error || !result.data) throw new Error("No se pudo actualizar el listado.");
    return result.data;
  };

  return (
    <section className="rounded-lg border border-border/50 bg-card/30" aria-label="Beneficio colectivo">
      <button type="button" disabled={disabled} aria-expanded={open} className="flex w-full items-center gap-2 p-4 text-left text-sm font-medium disabled:opacity-50"
        onClick={() => setOpen(!open)}>
        <Users aria-hidden className="h-4 w-4 shrink-0 text-primary" />
        Beneficio colectivo · Liberados
        <ChevronDown aria-hidden className={`ml-auto h-4 w-4 shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && !disabled && <div className="space-y-3 px-4 pb-4">
        {query.isError ? (
          <div role="alert" className="space-y-2">
            <p className="text-sm text-destructive">No se pudo consultar el beneficio colectivo.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => query.refetch()}>Reintentar</Button>
          </div>
        ) : !data ? <p role="status">Cargando…</p> : <>
          {saved && <Badge variant="secondary">{BENEFIT_ADMIN_STATE_LABEL[benefitAdminState(saved)]}</Badge>}
          {progress && <p className="text-sm">
            {progress.earned} {progress.earned === 1 ? "liberado" : "liberados"} según inscripciones · {progress.pending} por confirmar.
            {" "}Otorgados para profes: {progress.staff} · Para sortear: {progress.draw}.
          </p>}
          <details open={!saved || !!draft} className="space-y-3">
            <summary className="cursor-pointer text-sm font-medium">Reglas y cupos</summary>
            <p className="text-xs text-muted-foreground">Guardá estas reglas por separado del evento. El beneficio activo solo se muestra en carreras publicadas y visibles para alumnos con acceso a Beneficios.</p>
            <fieldset disabled={busy} className="min-w-0 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Label className="min-w-0 space-y-2">Desde<Input type="date" value={rules.valid_from} onChange={(e) => set({ valid_from: e.target.value })} /></Label>
                <Label className="min-w-0 space-y-2">Hasta inclusive<Input type="date" value={rules.valid_until} onChange={(e) => set({ valid_until: e.target.value })} /></Label>
                {fields.map(([key, label, min, max]) => (
                  <Label className="space-y-2" key={key}>{label}
                    <Input type="number" inputMode="numeric" step={1} min={min} max={max}
                      value={Number.isFinite(rules[key]) ? rules[key] : ""} onChange={(e) => set({ [key]: e.target.valueAsNumber })} />
                  </Label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Contá solo las inscripciones pagas. Si cada 9 pagos liberan el décimo cupo, cargá 9 y 1. Registrá el total otorgado recién cuando lo confirme la organización.</p>
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={rules.draw_open} disabled={busy || (!rules.draw_open && !(rules.granted > rules.staff_reserved))}
                  onCheckedChange={(v) => set({ draw_open: v === true })} />
                Abrir la inscripción al sorteo con los cupos restantes
              </Label>
              <Label className="block space-y-2">Condiciones para los alumnos
                <Textarea maxLength={1500} value={rules.conditions} onChange={(e) => set({ conditions: e.target.value })} />
              </Label>
              {stale && <p className="text-sm text-destructive" role="alert">Las reglas cambiaron desde que empezaste a editar. Descartá los cambios locales para ver la última versión.</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" disabled={!!stale} onClick={() => save("borrador")}>{saved?.status === "activo" ? "Volver a borrador" : "Guardar borrador"}</Button>
                <Button type="button" disabled={!!stale} onClick={() => save("activo")}>{saved?.status === "activo" ? "Guardar cambios" : "Guardar y activar"}</Button>
                {draft && <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Descartar cambios</Button>}
              </div>
            </fieldset>
          </details>
          {saved && <Roster data={data} busy={busy} refresh={refresh} review={(entry, status) =>
            mutation.mutate({ action: "review", id: entry.id, version: entry.version, status }, { onSuccess: () => toast.success("Inscripción actualizada") })
          } />}
        </>}
      </div>}
    </section>
  );
}
