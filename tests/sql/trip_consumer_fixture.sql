ALTER TABLE public.alumnos ADD COLUMN user_id uuid;
ALTER TABLE public.event_external_participants ADD COLUMN access_token text;
ALTER TABLE public.event_reservations ADD COLUMN access_token text,ADD COLUMN created_at timestamptz DEFAULT now();
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb $$;
