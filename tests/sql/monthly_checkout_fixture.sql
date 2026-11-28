CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
CREATE TABLE alumnos(id uuid PRIMARY KEY,user_id uuid,email text);
CREATE TABLE planes(id uuid PRIMARY KEY,precio numeric,categoria text);
CREATE TABLE precio_historial(plan_id uuid,precio_anterior numeric,precio_nuevo numeric,fecha_vigencia date,programado boolean);
CREATE TABLE descuentos(id uuid PRIMARY KEY,activo boolean,aplica_a text,evento_id uuid,categoria text,valor numeric,tipo text,vigencia_desde date,vigencia_hasta date);
CREATE TABLE descuentos_alumno(descuento_id uuid,alumno_id uuid,activo boolean,fecha_inicio date,fecha_fin date);
CREATE TABLE suscripciones(id uuid PRIMARY KEY,alumno_id uuid,plan_id uuid,fecha_inicio date,fecha_fin date,precio_base numeric,precio_final numeric,descuento_id uuid,estado text DEFAULT 'pendiente',cancelada_at timestamptz,pago_confirmado_at timestamptz,mp_status text,mp_payment_id text,created_at timestamptz DEFAULT now(),precio_excepcion_tipo text,precio_excepcion_valor numeric,precio_excepcion_autorizado_por uuid,precio_excepcion_at timestamptz,precio_excepcion_motivo text,precio_excepcion_vigencia_hasta date,metodo_pago text,origen_registro text,notas text);
CREATE TABLE audit_log(id uuid DEFAULT gen_random_uuid(),user_id uuid,user_role text,action text,entity_type text,entity_id text,details jsonb);
CREATE OR REPLACE FUNCTION public.tarifa_vigente_plan(_plan_id uuid, _fecha date)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT CASE WHEN _fecha >= h.fecha_vigencia THEN h.precio_nuevo ELSE h.precio_anterior END
       FROM public.precio_historial h
      WHERE h.plan_id = _plan_id AND h.programado
        AND _fecha >= h.fecha_vigencia - 62
      ORDER BY (_fecha >= h.fecha_vigencia) DESC,
               CASE WHEN _fecha >= h.fecha_vigencia THEN h.fecha_vigencia END DESC NULLS LAST,
               h.fecha_vigencia ASC
      LIMIT 1),
    (SELECT precio FROM public.planes WHERE id = _plan_id));
$$;


CREATE TABLE user_roles(user_id uuid,role text);
INSERT INTO user_roles VALUES('20000000-0000-4000-8000-000000000001','admin');
CREATE FUNCTION public.has_role(_user_id uuid,_role text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
