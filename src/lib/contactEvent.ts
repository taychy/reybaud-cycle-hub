export const CONTACT_EVENT_RECEIPT = "Recibimos tu solicitud. Administración se comunicará por WhatsApp. Para confirmar tu lugar se requiere una seña externa de USD 20 a Valentín Carsillo; los datos de transferencia se informarán por WhatsApp cuando estén disponibles. Esta solicitud no significa que hayas pagado ni que tu lugar esté confirmado.";

export const COLONIA_CONTACT_EVENT_ID = "0775a681-6c79-4b63-901a-f87a25591081";
export const CONTACT_PELOTON_OPTIONS = [
  { id: "g4", label: "G4 · 20 a 25 km/h" },
  { id: "g3", label: "G3 · 25 a 30 km/h" },
  { id: "g2", label: "G2 · 30 a 35 km/h" },
  { id: "g1", label: "G1 · 35 a 40 km/h" },
  { id: "no_se", label: "No sé mi pelotón" },
] as const;

// A first-line marker is persisted by the existing contact RPC, never in alumnos.grupo.
export function contactPelotonComment(peloton: string, comment: string): string {
  const option = CONTACT_PELOTON_OPTIONS.find(o => o.id === peloton);
  if (!option) throw new Error("Elegí en qué pelotón pedaleás.");
  const value = `[REYBAUD_PELOTON_V1:${option.id}]\n${comment}`;
  if (value.length > 600) throw new Error("Acortá tu comentario para poder enviar la solicitud.");
  return value;
}

export function readContactPeloton(comment: string): { label: string | null; comment: string } {
  const match = /^\[REYBAUD_PELOTON_V1:(g4|g3|g2|g1|no_se)\](?:\n|$)/.exec(comment);
  if (!match) return { label: null, comment };
  return { label: CONTACT_PELOTON_OPTIONS.find(o => o.id === match[1])?.label ?? null, comment: comment.slice(match[0].length) };
}

export function contactReceipt(depositRequired: boolean): string {
  return depositRequired ? CONTACT_EVENT_RECEIPT : "Recibimos tu solicitud. Administración se comunicará por WhatsApp para coordinar tu participación. Enviar la solicitud no significa que hayas pagado ni garantiza la confirmación final.";
}

export function isContactEvent(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  return (metadata as Record<string, unknown>).booking_mode === "contact_only";
}

export const contactStatusLabel: Record<string, string> = {
  recibida: "Pendiente contacto/seña",
  en_revision: "En coordinación con administración",
  rechazada: "Solicitud cerrada",
};

export function individualContactUrl(phone: string, name: string, title: string, eventUrl?: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola ${name}, somos de administración Reybaud. Te contactamos por tu solicitud para ${title}.${eventUrl ? `\n${eventUrl}` : ""}`)}`;
}