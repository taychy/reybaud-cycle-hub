import { z } from 'zod';
export type ConsumerRequestKind = 'baja' | 'arrepentimiento';
export const consumerRequestInputSchema = z.object({
 eventId: z.string().uuid(),kind: z.enum(['baja','arrepentimiento']),email: z.string().trim().email().max(254).transform(e=>e.toLowerCase()),
 reference: z.string().trim().max(150),message: z.string().trim().max(2000),
});
export const consumerReceiptSchema = z.object({ok:z.literal(true),receipt_code:z.string().uuid(),received_at:z.string().datetime({offset:true}),status:z.enum(['recibida','en_revision','cerrada'])});
export type ConsumerReceipt = z.infer<typeof consumerReceiptSchema>;
export function newConsumerSubmission() {
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 return {id:crypto.randomUUID(),secret:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')};
}
