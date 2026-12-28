-- La distribución de créditos regularizados solo la lee administración (política existente) y nadie la escribe a mano.
REVOKE ALL ON public.training_camp_credit_regularization_allocations FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.training_camp_credit_regularization_allocations FROM authenticated;