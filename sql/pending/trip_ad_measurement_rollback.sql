-- Reversión completa de trip_ad_measurement.sql. No toca pagos ni reservas.
DROP TRIGGER IF EXISTS zzz_trip_ad_purchase ON public.reservation_installments;
DROP TRIGGER IF EXISTS zzz_trip_ad_purchase ON public.reservation_payments;
DROP FUNCTION IF EXISTS public.get_trip_ad_purchases(uuid,text);
DROP FUNCTION IF EXISTS public.record_trip_ad_booking(uuid,text,boolean,jsonb);
DROP FUNCTION IF EXISTS public._trip_ad_purchase_trg();
DROP FUNCTION IF EXISTS public._trip_ad_record_purchase(uuid);
DROP FUNCTION IF EXISTS public._trip_ad_clean_attribution(jsonb);
DROP FUNCTION IF EXISTS public._trip_ad_config(uuid);
DROP TABLE IF EXISTS public.trip_ad_conversions;
