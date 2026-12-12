CREATE OR REPLACE FUNCTION public._trip_native_confirm_on_deposit_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rid uuid;
BEGIN
 -- Row types differ per table: read the key through jsonb so neither branch references a missing field.
 rid:=(to_jsonb(NEW)->>(CASE WHEN TG_TABLE_NAME='event_reservations' THEN 'id' ELSE 'reservation_id' END))::uuid;
 PERFORM public._trip_native_confirm_on_deposit(rid);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'trip native deposit confirmation trigger: %',SQLERRM;
 RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public._trip_native_confirm_on_deposit_trg() FROM PUBLIC, anon, authenticated;