-- Regresión del alta pública a novedades. Datos inventados; nunca corre contra la base real.
CREATE TEMP TABLE t_results (n serial, name text, ok boolean); GRANT ALL ON t_results TO PUBLIC; GRANT ALL ON SEQUENCE t_results_n_seq TO PUBLIC;
CREATE FUNCTION pg_temp.chk(name text, ok boolean) RETURNS void LANGUAGE sql AS $$ INSERT INTO t_results(name, ok) VALUES (name, coalesce(ok, false)) $$;
CREATE FUNCTION pg_temp.sub(e text, c boolean DEFAULT true, u jsonb DEFAULT '{}', w text DEFAULT NULL, v text DEFAULT 'conecta-2026-12', s text DEFAULT 'landing_conecta')
  RETURNS jsonb LANGUAGE sql AS $$ SELECT public.subscribe_marketing_newsletter(e, c, v, s, u, w) $$;

SET ROLE anon;
-- Validación de servidor
SELECT pg_temp.chk('sin consentimiento se rechaza', pg_temp.sub('nueva@fixture.test', false) = '{"ok":false,"error":"consent_required"}');
SELECT pg_temp.chk('consentimiento nulo se rechaza', pg_temp.sub('nueva@fixture.test', NULL) ->> 'error' = 'consent_required');
SELECT pg_temp.chk('email inválido se rechaza', pg_temp.sub('no-es-email') ->> 'error' = 'invalid_email');
SELECT pg_temp.chk('email con espacios internos se rechaza', pg_temp.sub('a b@fixture.test') ->> 'error' = 'invalid_email');
SELECT pg_temp.chk('email de más de 255 se rechaza', pg_temp.sub(repeat('a', 250) || '@fixture.test') ->> 'error' = 'invalid_email');
SELECT pg_temp.chk('dominio .invalid se rechaza', pg_temp.sub('x@algo.invalid') ->> 'error' = 'invalid_email');
SELECT pg_temp.chk('campo trampa completo se rechaza', pg_temp.sub('nueva@fixture.test', true, '{}', 'http://spam') ->> 'error' = 'invalid_request');
SELECT pg_temp.chk('versión de consentimiento desconocida se rechaza', pg_temp.sub('nueva@fixture.test', true, '{}', NULL, 'otra') ->> 'error' = 'invalid_request');
SELECT pg_temp.chk('origen desconocido se rechaza', pg_temp.sub('nueva@fixture.test', true, '{}', NULL, 'conecta-2026-12', 'otro') ->> 'error' = 'invalid_request');
-- Altas
SELECT pg_temp.chk('alta nueva responde ok sin datos', pg_temp.sub('  Nueva@Fixture.TEST ', true, '{"utm_source":"qr","utm_medium":"print","otra":"x","utm_term":5,"utm_campaign":""}') = '{"ok":true}');
SELECT pg_temp.chk('repetir el mismo día responde ok', pg_temp.sub('nueva@fixture.test') = '{"ok":true}');
SELECT pg_temp.chk('contacto ya activo responde igual', pg_temp.sub('activa@fixture.test') = '{"ok":true}');
SELECT pg_temp.chk('contacto con baja responde igual', pg_temp.sub('BAJA@fixture.test') = '{"ok":true}');
SELECT pg_temp.chk('baja por enlace sin contacto responde igual', pg_temp.sub('baja-link@fixture.test') = '{"ok":true}');
SELECT pg_temp.chk('rebote responde igual', pg_temp.sub('rebote@fixture.test') = '{"ok":true}');
-- Sin acceso anónimo a los datos
DO $$ BEGIN PERFORM 1 FROM public.marketing_signup_events; PERFORM pg_temp.chk('anónimo no lee registros', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.chk('anónimo no lee registros', true); END $$;
DO $$ BEGIN INSERT INTO public.marketing_signup_events(email, outcome, source, consent_version, consent_text) VALUES ('x@fixture.test','created','landing_conecta','v','t'); PERFORM pg_temp.chk('anónimo no escribe registros', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.chk('anónimo no escribe registros', true); END $$;
DO $$ BEGIN PERFORM 1 FROM public.marketing_contacts; PERFORM pg_temp.chk('anónimo no lee contactos', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.chk('anónimo no lee contactos', true); END $$;
RESET ROLE;

SELECT pg_temp.chk('rechazos no persisten nada', NOT EXISTS (SELECT 1 FROM public.marketing_signup_events WHERE email IN ('no-es-email','x@algo.invalid')));
SELECT pg_temp.chk('un solo contacto nuevo, normalizado', (SELECT count(*) FROM public.marketing_contacts WHERE email = 'nueva@fixture.test') = 1);
SELECT pg_temp.chk('contacto nuevo: lead con origen y etiqueta', (SELECT tipo = 'lead' AND origen = 'landing_conecta' AND tags = '{novedades_web}' AND opt_in_marketing FROM public.marketing_contacts WHERE email = 'nueva@fixture.test'));
SELECT pg_temp.chk('un solo registro por día para el email repetido', (SELECT count(*) FROM public.marketing_signup_events WHERE email = 'nueva@fixture.test') = 1);
SELECT pg_temp.chk('UTM solo con claves permitidas y texto', (SELECT utm = '{"utm_source":"qr","utm_medium":"print"}' FROM public.marketing_signup_events WHERE email = 'nueva@fixture.test'));
SELECT pg_temp.chk('registro guarda consentimiento, versión y origen', (SELECT outcome = 'created' AND consent_version = 'conecta-2026-12' AND source = 'landing_conecta' AND consent_text LIKE 'Acepto recibir novedades%' AND contact_id IS NOT NULL FROM public.marketing_signup_events WHERE email = 'nueva@fixture.test'));
SELECT pg_temp.chk('contacto activo no se modifica ni se duplica', (SELECT count(*) = 1 AND bool_and(tipo = 'importado' AND tags = '{vip}' AND origen IS NULL) FROM public.marketing_contacts WHERE email = 'activa@fixture.test'));
SELECT pg_temp.chk('contacto activo queda como ya suscripto', (SELECT outcome FROM public.marketing_signup_events WHERE email = 'activa@fixture.test') = 'already_subscribed');
SELECT pg_temp.chk('la baja previa NO se revierte', (SELECT opt_in_marketing = false AND opt_out_at IS NOT NULL FROM public.marketing_contacts WHERE email = 'baja@fixture.test'));
SELECT pg_temp.chk('baja previa queda como reactivación pendiente', (SELECT outcome FROM public.marketing_signup_events WHERE email = 'baja@fixture.test') = 'reactivation_pending');
SELECT pg_temp.chk('baja por enlace: sin contacto nuevo y supresión intacta', NOT EXISTS (SELECT 1 FROM public.marketing_contacts WHERE email = 'baja-link@fixture.test') AND EXISTS (SELECT 1 FROM public.suppressed_emails WHERE email = 'baja-link@fixture.test'));
SELECT pg_temp.chk('baja por enlace queda como reactivación pendiente', (SELECT outcome FROM public.marketing_signup_events WHERE email = 'baja-link@fixture.test') = 'reactivation_pending');
SELECT pg_temp.chk('rebote: sin contacto nuevo y queda suprimido', NOT EXISTS (SELECT 1 FROM public.marketing_contacts WHERE email = 'rebote@fixture.test') AND (SELECT outcome FROM public.marketing_signup_events WHERE email = 'rebote@fixture.test') = 'suppressed');
SELECT pg_temp.chk('la audiencia de marketing sigue excluyendo bajas', NOT EXISTS (SELECT 1 FROM public.marketing_contacts WHERE opt_in_marketing AND email IN ('baja@fixture.test','baja-link@fixture.test','rebote@fixture.test')));

-- Lectura administrativa
SET ROLE authenticated; SET request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
SELECT pg_temp.chk('usuario común no ve registros', (SELECT count(*) FROM public.marketing_signup_events) = 0);
SET request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
SELECT pg_temp.chk('admin ve los 5 registros', (SELECT count(*) FROM public.marketing_signup_events) = 5);
RESET ROLE;
SELECT pg_temp.chk('función con search_path fijo y sin PUBLIC', (SELECT proconfig::text LIKE '%search_path=public%' AND NOT has_function_privilege('public', p.oid, 'EXECUTE') FROM pg_proc p WHERE proname = 'subscribe_marketing_newsletter'));

SELECT name AS "FALLA" FROM t_results WHERE NOT ok;
SELECT count(*) FILTER (WHERE ok) AS ok, count(*) FILTER (WHERE NOT ok) AS fallas FROM t_results;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM t_results WHERE NOT ok) THEN RAISE EXCEPTION 'regresión con fallas'; END IF; END $$;
