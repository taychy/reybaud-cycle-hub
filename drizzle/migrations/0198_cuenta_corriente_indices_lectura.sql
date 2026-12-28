-- Solo índices no únicos para acelerar la lectura de Finanzas > Cuenta corriente
-- (is_subscription_paid / pago_monto_legacy). Sin DML ni cambios de lógica.
CREATE INDEX IF NOT EXISTS idx_mp_movements_suscripcion_approved
  ON public.mp_account_movements (suscripcion_id)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS idx_suscripciones_mp_payment_alumno_vigente
  ON public.suscripciones (mp_payment_id, alumno_id)
  WHERE cancelada_at IS NULL AND mp_payment_id IS NOT NULL;

ANALYZE public.mp_account_movements;
ANALYZE public.suscripciones;