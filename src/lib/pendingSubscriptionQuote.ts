import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

export const pendingSubscriptionQuoteSchema = z.object({
  ok: z.literal(true), paid: z.boolean(), id: z.string().uuid(), plan_id: z.string().uuid(),
  fecha_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fecha_fin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  precio_base: z.number().nonnegative(), precio_final: z.number().nonnegative(),
  descuento_id: z.string().uuid().nullable(),
});
export type PendingSubscriptionQuote = z.infer<typeof pendingSubscriptionQuoteSchema>;

export function parsePendingSubscriptionQuote(data: unknown): PendingSubscriptionQuote | null {
  if (data == null) return null;
  if (typeof data === "object" && "error" in data) throw new Error(String(data.error));
  const quote = pendingSubscriptionQuoteSchema.parse(data);
  if (quote.paid) throw new Error("Esta mensualidad ya está pagada; no se modificó.");
  return quote;
}

export async function getPendingSubscriptionQuote(alumnoId: string, planId: string, subId: string | null, fechaInicio: string) {
  const { data, error } = await supabase.rpc("get_pending_subscription_checkout" as any, {
    p_alumno_id: alumnoId, p_plan_id: planId, p_sub_id: subId, p_fecha_inicio: fechaInicio,
  });
  if (error) throw new Error(error.message);
  return parsePendingSubscriptionQuote(data);
}
