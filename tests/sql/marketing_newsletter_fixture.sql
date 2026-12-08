-- Réplica mínima y descartable del esquema real que toca el alta a novedades.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
CREATE TYPE public.app_role AS ENUM ('admin','alumno','coach','deposito');
CREATE TYPE public.marketing_contact_type AS ENUM ('lead','ex_alumno','evento_externo','manual','importado','whatsapp_web','cliente_tienda');
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT _user_id = '00000000-0000-0000-0000-00000000000a'::uuid AND _role = 'admin' $$;
CREATE FUNCTION public.is_super_admin(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE public.marketing_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE, nombre text, telefono text,
  tipo public.marketing_contact_type NOT NULL DEFAULT 'manual', origen text, tags text[] NOT NULL DEFAULT '{}',
  opt_in_marketing boolean NOT NULL DEFAULT true, opt_out_at timestamptz, last_campaign_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION public.marketing_contacts_normalize() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.email := lower(trim(NEW.email)); RETURN NEW; END $$;
CREATE TRIGGER trg_marketing_contacts_normalize BEFORE INSERT OR UPDATE ON public.marketing_contacts FOR EACH ROW EXECUTE FUNCTION public.marketing_contacts_normalize();
ALTER TABLE public.marketing_contacts ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.suppressed_emails (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, reason text NOT NULL, metadata jsonb, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.suppressed_emails ENABLE ROW LEVEL SECURITY;
INSERT INTO public.marketing_contacts (email, tipo, opt_in_marketing, opt_out_at, tags) VALUES
  ('activa@fixture.test', 'importado', true, NULL, '{vip}'),
  ('baja@fixture.test', 'importado', false, now() - interval '30 days', '{}');
INSERT INTO public.suppressed_emails (email, reason) VALUES ('baja-link@fixture.test', 'unsubscribe'), ('rebote@fixture.test', 'bounce');
