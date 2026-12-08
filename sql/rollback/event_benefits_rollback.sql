-- Reversa de drizzle/migrations/0151_race_benefits.sql y 0152_event_benefits_replace_race_benefits.sql.
-- NO se ejecuta sola. Solo elimina objetos de beneficios de carreras; no toca eventos, planes, suscripciones ni pagos.
-- Atención: borra los beneficios y códigos cargados.
DROP FUNCTION IF EXISTS public.admin_save_event_benefit(uuid, jsonb, jsonb);
DROP FUNCTION IF EXISTS public.get_my_event_benefits(uuid);
DROP FUNCTION IF EXISTS public.student_benefits_access_reason();
DROP FUNCTION IF EXISTS public._event_benefit_registration_url(text, jsonb);
DROP TABLE IF EXISTS public.event_benefit_codes;
DROP TABLE IF EXISTS public.event_benefits;
DROP FUNCTION IF EXISTS public._event_benefits_require_race();
-- Catálogo independiente retirado (vacío y bloqueado desde 0152):
DROP TABLE IF EXISTS public.race_benefit_codes;
DROP TABLE IF EXISTS public.race_benefits;
