import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Clock, MapPin, Users } from "lucide-react";
import {
  CLASS_SCHEDULE_LABEL,
  DECEMBER_2026_SCHEDULE,
  formatDays,
  formatPelotones,
  formatTeachers,
  slotsByDay,
  type SedeSchedule,
} from "@/lib/classSchedules";

interface ClassSchedulesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SedeBlock = ({ schedule }: { schedule: SedeSchedule }) => (
  <section className="rounded-xl border border-border bg-card/70 p-4">
    <h3 className="flex items-center gap-2 font-heading text-base font-semibold uppercase tracking-wider text-foreground">
      <MapPin className="w-4 h-4 shrink-0 text-cyan" />
      {schedule.sede}
    </h3>

    <div className="mt-3 space-y-3">
      {slotsByDay(schedule).map((group) => (
        <div key={group.day} className="border-l-2 border-cyan/40 pl-3">
          <p className="font-heading text-xs font-semibold uppercase tracking-widest text-cyan">
            {group.day}
          </p>
          <ul className="mt-2 space-y-2 sm:grid sm:grid-cols-2 sm:gap-2 sm:space-y-0">
            {group.slots.map((slot) => (
              <li
                key={`${slot.time}-${slot.pelotones.join("/")}`}
                className="rounded-lg border border-border/70 bg-background/60 px-3 py-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Clock className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                    {slot.time}
                  </span>
                  <span className="text-right text-xs font-medium text-cyan">
                    {formatPelotones(slot.pelotones)}
                  </span>
                </div>
                <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
                  <Users className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    <span className="font-medium text-foreground/90">
                      {formatTeachers(slot.teachers)}
                    </span>
                    <span className="text-muted-foreground"> · {formatDays(slot.days)}</span>
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  </section>
);

/**
 * Grilla de horarios de diciembre 2026 por sede. Solo lectura: no escribe en
 * la base ni registra asistencia.
 */
const ClassSchedulesDialog = ({ open, onOpenChange }: ClassSchedulesDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[88vh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-4 p-5 sm:p-6">
      <DialogHeader>
        <DialogTitle className="font-heading text-lg font-semibold uppercase tracking-wider">
          Horarios de clases
        </DialogTitle>
        <DialogDescription className="text-sm text-cyan">{CLASS_SCHEDULE_LABEL}</DialogDescription>
      </DialogHeader>

      <div className="-mr-1 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        {DECEMBER_2026_SCHEDULE.map((schedule) => (
          <SedeBlock key={schedule.sede} schedule={schedule} />
        ))}
      </div>

      <DialogFooter>
        <Button
          variant="outline"
          className="w-full sm:w-auto"
          onClick={() => onOpenChange(false)}
        >
          Cerrar
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export default ClassSchedulesDialog;
