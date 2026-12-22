-- Programación de San Luis Full y Mini. Crear una sola vez, apagada en la misma transacción.
-- Si ya existe, conservar su estado y su configuración. Nunca guardar la clave en cron.job.
-- Activar solo con la migración de envío aplicada y una prueba confirmada por Meta.
-- La entrada de Vault meta_capi_cron_secret corresponde a META_CAPI_CRON_SECRET del servidor.
WITH created AS MATERIALIZED (
 SELECT cron.schedule('meta-capi-dispatch', '0 * * * *', $cmd$
   SELECT net.http_post(
     url := 'https://tgqfakfloonbunwkdoug.supabase.co/functions/v1/meta-capi-dispatch',
     headers := jsonb_build_object('Content-Type','application/json',
       'x-cron-secret',sec.decrypted_secret),
     body := '{}'::jsonb, timeout_milliseconds := 30000)
   FROM vault.decrypted_secrets sec
   WHERE sec.name='meta_capi_cron_secret' AND length(sec.decrypted_secret)>=32
     AND to_regprocedure('public.trip_ad_ready_for_delivery(uuid)') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.trip_ad_conversions c
       WHERE c.event_id IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94')
         AND c.consent='granted' AND c.capi_status='retenido' AND c.capi_sent_at IS NULL
         AND c.capi_attempts<5 AND c.occurred_at>now()-interval '46 hours'
     );
 $cmd$) AS id
 WHERE NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname='meta-capi-dispatch' OR command LIKE '%/functions/v1/meta-capi-dispatch%')
)
SELECT id, cron.alter_job(id, active := false) AS disabled FROM created;
