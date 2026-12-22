-- PENDIENTE. Invocación periódica de meta-capi-dispatch (cada 15 min = 96 ejecuciones por día), creada DESACTIVADA.
-- Idempotente. La función además responde enabled:false sin credencial ni fecha de encendido.
-- Autenticación: encabezado x-cron-secret, leído en cada ejecución desde el almacén cifrado de la base
-- (entrada 'meta_capi_cron_secret', con el mismo valor que el secreto CRON_SECRET del backend). El valor nunca
-- queda escrito en la tarea; sin esa entrada la llamada sale sin encabezado y la función responde 401.
-- Encender:  SELECT cron.alter_job((SELECT jobid FROM cron.job WHERE jobname='meta-capi-dispatch'), active := true);
-- Apagar:    … active := false.   Quitar: trip_ad_capi_dispatch_rollback.sql
DO $$
DECLARE j bigint;
BEGIN
 PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='meta-capi-dispatch';
 j := cron.schedule('meta-capi-dispatch', '*/15 * * * *', $cmd$
   select net.http_post(
     url := 'https://tgqfakfloonbunwkdoug.supabase.co/functions/v1/meta-capi-dispatch',
     headers := jsonb_strip_nulls(jsonb_build_object('Content-Type','application/json',
       'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='meta_capi_cron_secret' limit 1))),
     body := '{}'::jsonb, timeout_milliseconds := 30000);
 $cmd$);
 PERFORM cron.alter_job(j, active := false);
END $$;
