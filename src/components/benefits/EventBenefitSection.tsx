import EventBenefitCard from "@/components/benefits/EventBenefitCard";
import { useMyEventBenefits } from "@/hooks/useMyEventBenefits";

/**
 * Beneficio dentro de la ficha de una carrera. Solo aparece para un alumno autorizado y con beneficio vigente;
 * para visitantes o alumnos sin derecho no se muestra nada (ni se revela que existe un cupón).
 */
const EventBenefitSection = ({ eventId }: { eventId: string }) => {
  const q = useMyEventBenefits(eventId);
  const benefit = q.data?.access ? q.data.benefits.find((b) => b.event_id === eventId) : undefined;
  if (!benefit) return null;
  return <EventBenefitCard benefit={benefit} embedded />;
};

export default EventBenefitSection;
