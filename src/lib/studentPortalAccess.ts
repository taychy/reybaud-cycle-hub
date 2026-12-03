export const STUDENT_PORTAL_SUSPENSION_MESSAGE = "Tu acceso a la app está temporalmente suspendido mientras Administración revisa tu situación. Comunicate con Natalia para regularizarlo.";

export interface PortalAccessReview {
  alumno_id: string; nombre: string; apellido: string | null; email: string;
  blocked: boolean; reason: string; created_at: string; revision: string;
  released_at: string | null; released_by: string | null; release_note: string | null;
}
export interface PortalReviewContext {
  alumno_id: string; revision: string; blocked: boolean; snapshot_hash: string;
  snapshot: {
    subscriptions: { id: string; plan: string | null; estado: string; fecha_inicio: string | null; fecha_fin: string | null; pago_confirmado_at: string | null; precio_final: number | null; precio_base: number | null; cancelada_at: string | null }[];
    ledger: { fecha: string; concepto: string; debe: number; haber: number; moneda: string; estado: string | null }[];
  };
  audit: { id: string; action: string; actor: string | null; authority: string; note: string; occurred_at: string }[];
}
export function canConfirmPortalRelease(note: string, subscriptionReviewed: boolean, ledgerReviewed: boolean) {
  return note.trim().length >= 10 && subscriptionReviewed && ledgerReviewed;
}