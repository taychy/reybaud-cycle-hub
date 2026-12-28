import { useId, useRef, useState } from "react";
import { Bike, CheckCircle2, Clock, Gift, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useGroupAction } from "@/hooks/useGroupBenefits";
import { formatBenefitDate, isOpenEndedBenefit } from "@/lib/eventBenefits";
import { groupProgress, type GroupAction, type GroupBenefit } from "@/lib/groupBenefits";

type Props = { group: GroupBenefit };
const spots = (n: number) => n === 1 ? "1 cupo" : `${n} cupos`;
const complete = {
  report: "Recibimos tu aviso. La Escuela va a revisar tu inscripción.",
  withdraw: "Retiraste el aviso. Tu inscripción a la carrera sigue igual.",
  draw: "Ya estás en el sorteo.",
  leave_draw: "Saliste del sorteo.",
};

function Participation({ group }: Props) {
  const { my_status: status } = group;
  const sending = useRef(false);
  const mutation = useGroupAction(group.event_id);
  const [distance, setDistance] = useState(group.my_distance ?? "");
  const [reference, setReference] = useState(group.my_reference ?? "");
  const consentId = useId();
  const busy = mutation.isPending;
  const drawOpen = group.draw_open && group.granted > group.staff_reserved;
  const act = (request: GroupAction) => {
    if (sending.current || busy) return;
    sending.current = true;
    mutation.mutate(request, {
      onSuccess: () => toast.success(complete[request.action]),
      onSettled: () => { sending.current = false; },
    });
  };

  if (status === "validada") {
    return <p role="status" className="flex items-center gap-2 font-medium text-success">
      <CheckCircle2 className="size-5 shrink-0" aria-hidden />Tu inscripción ya sumó al equipo.
    </p>;
  }
  if (status === "sorteo") {
    return <div>
      <p role="status" className="font-medium">{drawOpen ? "Ya estás en el sorteo." : "Te anotaste al sorteo. La convocatoria está cerrada."}</p>
      {drawOpen && <Button type="button" variant="link" className="min-h-11 px-0" disabled={busy} onClick={() => act({ action: "leave_draw" })}>Salir del sorteo</Button>}
    </div>;
  }

  const rejected = status === "rechazada";
  return (
    <div className="space-y-2" aria-busy={busy}>
      {status === "pendiente" ? (
        <p role="status" className="flex items-center gap-2 font-medium">
          <Clock className="size-5 shrink-0 text-primary" aria-hidden />Recibimos tu aviso. Está en revisión.
        </p>
      ) : (
        <>
          {rejected && <p role="status">No pudimos validar tu inscripción. Revisá los datos y volvé a enviarlos.</p>}
          <details open={rejected || undefined}>
            <summary className="cursor-pointer py-3 font-medium text-primary">Distancia y número de inscripción (opcional)</summary>
            <div className="grid gap-2 pb-1">
              <label>Distancia
                <Input maxLength={60} autoComplete="off" placeholder="Ej. 100 km" disabled={busy} value={distance} onChange={e => setDistance(e.target.value)} />
              </label>
              <label>Número de inscripción
                <Input maxLength={80} autoComplete="off" disabled={busy} value={reference} onChange={e => setReference(e.target.value)} />
              </label>
            </div>
          </details>
          <p className="text-xs leading-relaxed text-muted-foreground" id={consentId}>
            Al sumar, confirmás que ya pagaste la carrera y autorizás a la Escuela a compartir tu nombre, apellido, distancia y número de inscripción con la organización, y tu email si lo necesita.
          </p>
          <Button type="button" className="h-auto min-h-12 w-full whitespace-normal bg-primary font-semibold text-accent-foreground" aria-describedby={consentId} disabled={busy}
            onClick={() => act({ action: "report", distance: distance.trim(), reference: reference.trim() })}>
            <Plus aria-hidden />{busy && mutation.variables?.action === "report" ? "Enviando aviso…" : rejected ? "Volver a enviar mi aviso" : "Ya me inscribí · Sumar al equipo"}
          </Button>
        </>
      )}
      {(status === "pendiente" || rejected) && (
        <Button type="button" variant="link" className="min-h-11 px-0" disabled={busy} onClick={() => act({ action: "withdraw" })}>
          Retirar mi aviso
        </Button>
      )}
      {drawOpen && !status && (
        <div className="space-y-2 border-t border-border pt-3">
          <p>Si todavía no te inscribiste a la carrera, podés participar del sorteo.</p>
          <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={busy} onClick={() => act({ action: "draw" })}>
            <Gift aria-hidden />Quiero participar del sorteo
          </Button>
        </div>
      )}
    </div>
  );
}

export default function GroupBenefitPanel({ group }: Props) {
  const { isImpersonating } = useImpersonation();
  const { reported, validated, paid_per_block: goal, spots_per_block: reward, staff_reserved: reserved } = group;
  const { staff, draw, pending, remainder, missing, earned } = groupProgress(group, validated);
  const awaiting = pending > 0 && remainder === 0;
  const current = awaiting ? goal : remainder;

  return (
    <section aria-label="Beneficio en equipo" className="space-y-3 rounded-lg border border-border bg-background p-3 text-sm">
      <div className="space-y-1">
        <h3 className="font-heading text-lg font-semibold">Beneficio en equipo</h3>
        <p>Por cada {goal === 1 ? "inscripción validada" : `${goal} inscripciones validadas`}, la Escuela puede pedir {spots(reward)} sin cargo.</p>
        <p>
          {reserved === 0 ? "Los cupos se sortean" : reserved === 1 ? "El primer cupo es para un profe. Los demás se sortean" : `Los primeros ${reserved} cupos son para los profes. Los demás se sortean`} entre alumnos que todavía no se inscribieron.
        </p>
        {group.conditions && <p className="whitespace-pre-line break-words">{group.conditions}</p>}
        {!isOpenEndedBenefit(group.valid_until) && <p className="text-muted-foreground">Participá hasta el {formatBenefitDate(group.valid_until)} inclusive.</p>}
      </div>

      <div className="space-y-2 tabular-nums" aria-live="polite">
        <div className="flex items-center gap-3">
          <span className="font-heading text-4xl font-semibold">{reported}</span>
          <div>
            <p className="font-medium">{reported === 1 ? "Inscripción informada" : "Inscripciones informadas"}</p>
            <p className="text-muted-foreground">{validated} {validated === 1 ? "validada" : "validadas"} · {reported - validated} en revisión</p>
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 font-medium">
          <span>{awaiting ? "Grupo completo" : "Próximo grupo"}</span>
          <span className="text-primary">{current} de {goal}</span>
        </div>
        <Progress aria-label="Avance con inscripciones validadas" aria-valuetext={`${current} de ${goal}`} value={current * 100 / goal} className="h-2.5" />
        {!awaiting && <p>{missing === 1 ? "Falta 1 inscripción validada" : `Faltan ${missing} inscripciones validadas`} para completar el grupo.</p>}
        {earned > 0 && <p>{spots(earned)} {earned === 1 ? "estimado" : "estimados"}{pending > 0 && ` · ${pending} sin confirmar`}</p>}
      </div>

      {group.granted > 0 && <div className="space-y-2 border-y border-border py-3">
        <p className="font-medium">{spots(group.granted)} {group.granted === 1 ? "confirmado" : "confirmados"} por la organización</p>
        {reserved > 0 && <p className="flex items-center gap-2"><Bike className="size-4 shrink-0" aria-hidden />Profes de la Escuela <span className="ml-auto whitespace-nowrap">{spots(staff)}</span></p>}
        <p className="flex items-center gap-2"><Gift className="size-4 shrink-0" aria-hidden />Sorteo de la comunidad <span className="ml-auto whitespace-nowrap">{spots(draw)}</span></p>
      </div>}

      {group.can_participate && !isImpersonating ? (
        <Participation key={`${group.event_id}-${group.my_status}`} group={group} />
      ) : <p className="text-muted-foreground">Vista de solo lectura.</p>}
    </section>
  );
}
