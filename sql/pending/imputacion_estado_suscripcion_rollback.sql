-- Reversión manual de la reconciliación de estado por imputaciones (no se aplica sola).
-- No restaura estados ya cambiados: el historial queda en suscripcion_imputacion_estado_log.
DROP TRIGGER IF EXISTS trg_pagos_imputaciones_reconciliar_suscripcion ON public.pagos_imputaciones;
DROP TRIGGER IF EXISTS a_b_cubierta_por_imputacion_no_vence ON public.suscripciones;
DROP FUNCTION IF EXISTS public.tg_pagos_imputaciones_reconciliar_suscripcion();
DROP FUNCTION IF EXISTS public.tg_suscripcion_cubierta_por_imputacion_no_vence();
DROP FUNCTION IF EXISTS public.run_imputacion_estado_regression_tests();
DROP FUNCTION IF EXISTS public.reconciliar_suscripcion_por_imputaciones(uuid,uuid);
-- vw_pagos_por_cobrar: volver a la definición previa (amount = COALESCE(s.precio_final, p.precio, 0), sin filtro por imputaciones).
-- anular_imputacion conserva la verificación de administración a propósito.
