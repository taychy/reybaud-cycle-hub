-- Reversa de drizzle/migrations/0151_race_benefits.sql (beneficios y cupones de carreras).
-- NO se ejecuta sola. Solo elimina los objetos nuevos; no toca planes, suscripciones, pagos ni descuentos.
-- Atención: borra los beneficios y códigos cargados.
DROP FUNCTION IF EXISTS public.admin_save_race_benefit(uuid, jsonb, jsonb);
DROP FUNCTION IF EXISTS public.get_my_race_benefits();
DROP FUNCTION IF EXISTS public.race_benefits_access_reason();
DROP TABLE IF EXISTS public.race_benefit_codes;
DROP TABLE IF EXISTS public.race_benefits;
