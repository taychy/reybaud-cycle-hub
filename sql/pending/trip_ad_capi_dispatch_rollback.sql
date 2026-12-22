-- Reversión de trip_ad_capi_dispatch.sql y trip_ad_capi_schedule.sql. No toca pagos ni reservas.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='meta-capi-dispatch';
 END IF;
END $$;
DROP FUNCTION IF EXISTS public.revoke_trip_ad_consent(text[]);
ALTER TABLE public.trip_ad_conversions DROP COLUMN IF EXISTS capi_claimed_at;
