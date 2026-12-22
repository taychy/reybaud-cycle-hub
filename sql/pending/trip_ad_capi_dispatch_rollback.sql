-- Reversión de trip_ad_capi_dispatch.sql y trip_ad_capi_schedule.sql. No toca pagos ni reservas.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='meta-capi-dispatch';
 END IF;
END $$;
-- Restaurar la consulta del navegador sin depender de la columna de toma.
CREATE OR REPLACE FUNCTION public.get_trip_ad_purchases(p_booking_id uuid,p_secret text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $
BEGIN
 IF p_secret IS NULL OR length(p_secret)<64 OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_bookings
     WHERE id=p_booking_id AND receipt_hash=encode(extensions.digest(p_secret,'sha256'),'hex')) THEN RETURN '[]'::jsonb; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('event_id',c.meta_event_id,'value',c.value,'currency',c.currency,'modality',c.modality,'trip_id',c.event_id))
   FROM public.trip_ad_conversions c JOIN public.trip_assisted_reservations tr ON tr.reservation_id=c.reservation_id
  WHERE tr.booking_id=p_booking_id AND c.event_name='purchase' AND c.consent='granted' AND c.occurred_at>now()-interval '7 days'),'[]'::jsonb);
END $;
REVOKE ALL ON FUNCTION public.get_trip_ad_purchases(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trip_ad_purchases(uuid,text) TO anon,authenticated,service_role;
DROP FUNCTION IF EXISTS public.trip_ad_ready_for_delivery(uuid);
DROP FUNCTION IF EXISTS public.revoke_trip_ad_consent(text[]);
ALTER TABLE public.trip_ad_conversions DROP COLUMN IF EXISTS capi_claimed_at;
