CREATE OR REPLACE FUNCTION public._contact_event_block_native() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_event_id uuid;
BEGIN
  v_event_id := (to_jsonb(NEW)->>'event_id')::uuid;
  IF v_event_id IS NULL THEN
    SELECT event_id INTO v_event_id FROM public.event_packages WHERE id=(to_jsonb(NEW)->>'package_id')::uuid;
  END IF;
  IF EXISTS (SELECT 1 FROM public.events WHERE id=v_event_id AND metadata->>'booking_mode'='contact_only') THEN
    RAISE EXCEPTION 'Este evento recibe solicitudes de contacto: reservas financieras, alojamiento y cobros no habilitados';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._contact_event_block_native() FROM PUBLIC, anon, authenticated;