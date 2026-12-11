-- Retire only the extraordinary 03/12/2026 portal review gate.
-- Preserve normal ownership, roles, subscription/plan checks and immutable history.
-- Old installed clients may still call the retired RPC until their next update.
DO $retire$
DECLARE
 p record;
 u text;
 c text;
 definition text;
 hook text;
 prefix constant text := '(student_portal_data_allowed() AND ';
 training_clause constant text := $clause$ AND (NOT EXISTS(SELECT 1 FROM public.alumno_portal_access_reviews r WHERE r.alumno_id=a.id AND r.blocked) OR (auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.has_role(auth.uid(),'coach'::public.app_role) OR public.has_role(auth.uid(),'deposito'::public.app_role))))$clause$;
 benefit_clause constant text := $clause$  IF public.student_portal_is_blocked() THEN RETURN 'suspendido'; END IF;$clause$;
 trip_clause constant text := ' AND public.student_portal_data_allowed()';
BEGIN
 -- Fail closed if a later migration changed the hook or if any unknown active review exists.
 SELECT substring(s from length('pgrst.db_pre_request=')+1) INTO hook
 FROM pg_roles r CROSS JOIN LATERAL unnest(r.rolconfig) s
 WHERE r.rolname='authenticator' AND s LIKE 'pgrst.db_pre_request=%';
 IF hook IS NOT NULL AND hook <> 'public.check_student_portal_request' THEN
   RAISE EXCEPTION 'Another API pre-request hook exists; review before retiring';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_db_role_setting d CROSS JOIN LATERAL unnest(d.setconfig) s
   WHERE d.setdatabase<>0 AND d.setrole IN (0,(SELECT oid FROM pg_roles WHERE rolname='authenticator'))
     AND s LIKE 'pgrst.db_pre_request=%') THEN
   RAISE EXCEPTION 'Database-scoped API pre-request hook exists; review before retiring';
 END IF;
 IF EXISTS (SELECT 1 FROM public.alumno_portal_access_reviews WHERE blocked AND
   (authority IS DISTINCT FROM 'Orden explícita de Scarlett Tayná · 03/12/2026' OR
    reason IS DISTINCT FROM 'Revisión administrativa individual pendiente · auditoría 02/12/2026')) THEN
   RAISE EXCEPTION 'Unexpected active portal review; not retiring it automatically';
 END IF;

 -- Preserve the entire remaining policy expression (including later security changes).
 -- Only accept the precise top-level conjunction added by 0146.
 FOR p IN SELECT * FROM pg_policies WHERE schemaname='public' AND
   (coalesce(qual,'') LIKE '%student_portal_data_allowed%' OR coalesce(with_check,'') LIKE '%student_portal_data_allowed%')
 LOOP
   u := p.qual; c := p.with_check;
   IF coalesce(u,'') LIKE '%student_portal_data_allowed%' THEN
     IF left(u,length(prefix))<>prefix OR right(u,1)<>')' THEN RAISE EXCEPTION 'Unexpected USING: %.%',p.tablename,p.policyname; END IF;
     u := substr(u,length(prefix)+1,length(u)-length(prefix)-1);
     IF u='' OR u LIKE '%student_portal_data_allowed%' THEN RAISE EXCEPTION 'Ambiguous USING: %.%',p.tablename,p.policyname; END IF;
   END IF;
   IF coalesce(c,'') LIKE '%student_portal_data_allowed%' THEN
     IF left(c,length(prefix))<>prefix OR right(c,1)<>')' THEN RAISE EXCEPTION 'Unexpected WITH CHECK: %.%',p.tablename,p.policyname; END IF;
     c := substr(c,length(prefix)+1,length(c)-length(prefix)-1);
     IF c='' OR c LIKE '%student_portal_data_allowed%' THEN RAISE EXCEPTION 'Ambiguous WITH CHECK: %.%',p.tablename,p.policyname; END IF;
   END IF;
   EXECUTE format('ALTER POLICY %I ON %I.%I%s%s',p.policyname,p.schemaname,p.tablename,
      CASE WHEN u IS NOT NULL THEN ' USING ('||u||')' ELSE '' END,
      CASE WHEN c IS NOT NULL THEN ' WITH CHECK ('||c||')' ELSE '' END);
 END LOOP;
 IF EXISTS (SELECT 1 FROM pg_policies WHERE coalesce(qual,'') LIKE '%student_portal_data_allowed%' OR coalesce(with_check,'') LIKE '%student_portal_data_allowed%') THEN
   RAISE EXCEPTION 'Unexpected remaining policy dependency';
 END IF;

 -- Preserve every other part of the current function definitions and their grants.
 definition:=pg_get_functiondef('public.alumno_puede_ver_entrenamientos(uuid)'::regprocedure);
 IF strpos(definition,training_clause)=0 OR length(definition)-length(replace(definition,training_clause,''))<>length(training_clause) THEN
   RAISE EXCEPTION 'Unexpected current training gate definition';
 END IF;
 EXECUTE replace(definition,training_clause,'');
 definition:=pg_get_functiondef('public.student_benefits_access_reason()'::regprocedure);
 IF strpos(definition,benefit_clause)=0 OR length(definition)-length(replace(definition,benefit_clause,''))<>length(benefit_clause) THEN
   RAISE EXCEPTION 'Unexpected current benefits gate definition';
 END IF;
 EXECUTE replace(definition,benefit_clause,'');
 definition:=pg_get_functiondef('public._trip_camp_prep_res(uuid,boolean)'::regprocedure);
 IF strpos(definition,trip_clause)=0 OR length(definition)-length(replace(definition,trip_clause,''))<>length(trip_clause) THEN
   RAISE EXCEPTION 'Unexpected current trip preparation gate definition';
 END IF;
 EXECUTE replace(definition,trip_clause,'');

 IF hook='public.check_student_portal_request' THEN
   EXECUTE 'ALTER ROLE authenticator RESET pgrst.db_pre_request';
 END IF;
END $retire$;

-- Production already recorded 55 releases. On a clean replay of migrations this
-- retires the original cohort and records the decision without duplicating history.
WITH retired AS (
 UPDATE public.alumno_portal_access_reviews
 SET blocked=false,released_at=now(),released_by=NULL,revision=gen_random_uuid(),
     release_note='Retiro del bloqueo extraordinario por decisión expresa de Scarlett Tayná del 11/12/2026. No constituye regularización financiera ni modifica las restricciones ordinarias.'
 WHERE blocked AND authority='Orden explícita de Scarlett Tayná · 03/12/2026'
   AND reason='Revisión administrativa individual pendiente · auditoría 02/12/2026'
 RETURNING alumno_id,release_note
)
INSERT INTO public.alumno_portal_access_audit(alumno_id,action,actor,authority,note)
SELECT alumno_id,'released',NULL,'Orden explícita de Scarlett Tayná · 11/12/2026',release_note FROM retired;

-- Keep the historical API signatures, with original privileges, for stale PWA
-- bundles / pooled connections. These no longer perform any access control.
CREATE OR REPLACE FUNCTION public.student_portal_is_blocked()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.student_portal_data_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT true $$;
CREATE OR REPLACE FUNCTION public.check_student_portal_request()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RETURN; END $$;
COMMENT ON FUNCTION public.student_portal_is_blocked() IS 'Retired 2026-12-11; old installed clients only; no operational block.';
COMMENT ON FUNCTION public.student_portal_data_allowed() IS 'Retired 2026-12-11; compatibility only; not an authorization check.';
COMMENT ON FUNCTION public.check_student_portal_request() IS 'Retired 2026-12-11; compatibility for old pooled connections only.';

CREATE OR REPLACE FUNCTION public.admin_release_portal_access(p_alumno_id uuid,p_revision uuid,p_snapshot_hash text,p_note text,p_subscription_reviewed boolean,p_ledger_reviewed boolean,p_confirm boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RAISE EXCEPTION 'Solo administración autorizada' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'El bloqueo extraordinario fue retirado; el historial es de solo lectura.';
END $$;
NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
