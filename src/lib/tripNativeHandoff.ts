import { z } from 'zod';

export const nativePreflightSchema = z.object({
  ok: z.literal(true),
  can_prepare: z.boolean(),
  converted: z.boolean(),
  reservation_count: z.number().int().nonnegative(),
  blockers: z.array(z.string()),
  payment_enabled: z.literal(false),
});
export type NativePreflight = z.infer<typeof nativePreflightSchema>;

export const nativeCheckoutSummarySchema = z.object({
  event_id: z.string().uuid(), package_id: z.string().uuid(), package: z.string(),
  check_in: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), check_out: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  price: z.number().positive(), currency: z.literal('ARS'),
  provider: z.object({ name: z.string().min(1), tax_id: z.string().min(1), address: z.string().min(1), contact: z.string().min(1) }),
  insurance: z.object({ accredited: z.literal(true), policy_number: z.string().min(1), proof_reference: z.string().min(1), insurer: z.string().min(1), validity: z.string().min(1), risks: z.string().min(1), limits: z.string().min(1), exclusions: z.string().min(1) }),
  source_sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  payment_plan: z.object({ calculated: z.object({
    total: z.number().positive(),
    installments: z.array(z.object({ numero: z.number().int(), descripcion: z.string(), monto: z.number().nonnegative(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).min(1),
  }) }),
}).superRefine((s, ctx) => {
  const sum = s.payment_plan.calculated.installments.reduce((total, i) => total + i.monto, 0);
  if (Math.abs(sum - s.price) > 0.01 || s.payment_plan.calculated.total !== s.price) ctx.addIssue({ code: 'custom', message: 'Plan inconsistente con el precio individual' });
});
export type NativeCheckoutSummary = z.infer<typeof nativeCheckoutSummarySchema>;

/** Admin-reviewed individual contacts, not the shared email of a group request. */
export function nativeParticipantEmails(emails: string[], peopleCount: number): string[] {
  const result = z.array(z.string().trim().email()).length(peopleCount).parse(emails).map(e => e.toLowerCase());
  if (new Set(result).size !== result.length) throw new Error('Cada persona necesita un contacto individual distinto.');
  return result;
}