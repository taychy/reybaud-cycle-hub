export const CONTACT_EVENT_RECEIPT = "Recibimos tu solicitud. Administración se comunicará por WhatsApp para coordinar el pago. Enviar la reserva no significa que hayas pagado ni garantiza confirmación final";

export function isContactEvent(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  return (metadata as Record<string, unknown>).booking_mode === "contact_only";
}

export const contactStatusLabel: Record<string, string> = {
  recibida: "Pendiente de contacto/confirmación",
  en_revision: "En coordinación con administración",
  rechazada: "Solicitud cerrada",
};

export function individualContactUrl(phone: string, name: string, title: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola ${name}, somos de administración Reybaud. Te contactamos por tu solicitud para ${title}.`)}`;
}