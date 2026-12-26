-- Permiso de un solo uso para la tarea programada del recordatorio mensual.
-- Solo se guarda el hash; el valor lo genera el propio cron y viaja una única vez en la llamada.
CREATE TABLE IF NOT EXISTS public.cron_run_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
ALTER TABLE public.cron_run_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cron_run_tickets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.cron_run_tickets FROM service_role;
GRANT SELECT, UPDATE (consumed_at) ON public.cron_run_tickets TO service_role;
GRANT SELECT, INSERT, DELETE ON public.cron_run_tickets TO postgres;
COMMENT ON TABLE public.cron_run_tickets IS 'Permisos de un solo uso de tareas programadas (solo hash). Sin acceso para anon/authenticated ni RPC.';

CREATE OR REPLACE FUNCTION public._cron_run_ticket_consume_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Con el reloj de la base: ni usado, ni vencido; lo único que cambia es la marca de uso.
  IF OLD.consumed_at IS NOT NULL OR OLD.expires_at <= now() OR NEW.consumed_at IS NULL THEN
    RETURN NULL;
  END IF;
  NEW := OLD;
  NEW.consumed_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._cron_run_ticket_consume_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_cron_run_ticket_consume_guard ON public.cron_run_tickets;
CREATE TRIGGER trg_cron_run_ticket_consume_guard
  BEFORE UPDATE ON public.cron_run_tickets
  FOR EACH ROW EXECUTE FUNCTION public._cron_run_ticket_consume_guard();

-- Mismo job y mismo horario: solo cambia el comando, que ahora emite el permiso y lo envía en la llamada.
DO $do$
DECLARE v_id bigint; v_sched text;
BEGIN
  SELECT jobid, schedule INTO v_id, v_sched FROM cron.job WHERE jobname = 'monthly-plan-changes-reminder';
  IF v_id IS NULL OR v_sched <> '0 13 25 * *' THEN
    RAISE EXCEPTION 'job monthly-plan-changes-reminder no encontrado o con otro horario';
  END IF;
  PERFORM cron.alter_job(job_id := v_id, command := $cmd$
    WITH t AS MATERIALIZED (
      SELECT encode(extensions.gen_random_bytes(32), 'hex') AS tok
    ), purge AS (
      DELETE FROM public.cron_run_tickets
      WHERE job = 'monthly-plan-changes-reminder' AND created_at < now() - interval '1 day'
    ), ins AS (
      INSERT INTO public.cron_run_tickets (job, token_hash, expires_at)
      SELECT 'monthly-plan-changes-reminder', encode(extensions.digest(tok, 'sha256'), 'hex'), now() + interval '3 minutes'
      FROM t
      RETURNING id
    )
    SELECT net.http_post(
      url := 'https://tgqfakfloonbunwkdoug.supabase.co/functions/v1/send-monthly-plan-changes-reminder',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRncWZha2Zsb29uYnVud2tkb3VnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE5NDcwNjcsImV4cCI6MjA4NzUyMzA2N30.wESViBAO2oP0aTSIrgXVkIS8qJXgW4f0GtKWShHuf_o', 'x-cron-ticket', t.tok),
      body := jsonb_build_object('source', 'cron')
    )
    FROM t, ins;
  $cmd$);
END $do$;
