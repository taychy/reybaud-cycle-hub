export const CONTACT_EVENT_RECEIPT = "Recibimos tu solicitud. Administración se comunicará por WhatsApp. Para confirmar tu lugar se requiere una seña externa de USD 20 a Valentín Carsillo; los datos de transferencia se informarán por WhatsApp cuando estén disponibles. Esta solicitud no significa que hayas pagado ni que tu lugar esté confirmado.";

export function isContactEvent(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  return (metadata as Record<string, unknown>).booking_mode === "contact_only";
}

export const contactStatusLabel: Record<string, string> = {
  recibida: "Pendiente contacto/seña",
  en_revision: "En coordinación con administración",
  rechazada: "Solicitud cerrada",
};

export function individualContactUrl(phone: string, name: string, title: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola ${name}, somos de administración Reybaud. Te contactamos por tu solicitud para ${title}.`)}`;
}