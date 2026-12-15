-- PENDIENTE DE APLICAR como migración registrada (la herramienta de migraciones está desactivada por preferencia).
ALTER TABLE public.public_jornadas ADD COLUMN requires_arrival boolean NOT NULL DEFAULT false;
ALTER TABLE public.public_jornada_attendees
  ADD COLUMN arrival_mode text CHECK (arrival_mode IN ('bici','auto')),
  ADD COLUMN device text CHECK (device IS NULL OR length(device) <= 120),
  ADD COLUMN sensors text CHECK (sensors IS NULL OR length(sensors) <= 200),
  ADD COLUMN setup_goal text CHECK (setup_goal IS NULL OR length(setup_goal) <= 500);

INSERT INTO public.public_jornadas(slug,title,activity_date,capacity,is_open,requires_arrival)
VALUES('scott-19-diciembre','Jornada Scott: tecnología aplicada al ciclismo','2026-12-19',20,true,true)
ON CONFLICT (slug) DO NOTHING;

-- Same guard as before plus: a jornada that requires it never confirms a seat without arrival mode,
-- whichever function writes the row. The mode of the write in progress comes from a transaction-local value.
CREATE OR REPLACE FUNCTION public.jornada_capacity_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.public_jornadas; v_mode text;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.jornada_id IS DISTINCT FROM OLD.jornada_id OR NEW.token_hash IS DISTINCT FROM OLD.token_hash) THEN
   RAISE EXCEPTION 'Identidad inmutable';
 END IF;
 SELECT * INTO j FROM public.public_jornadas WHERE id=NEW.jornada_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Jornada inexistente'; END IF;
 NEW.phone:=public.jornada_normalize_phone(NEW.phone);
 v_mode:=nullif(current_setting('app.jornada_arrival',true),'');
 IF v_mode IN ('bici','auto') THEN NEW.arrival_mode:=v_mode; END IF;
 IF NEW.response='voy' AND j.requires_arrival AND NEW.arrival_mode IS NULL THEN
   RAISE EXCEPTION 'Elegí cómo llegás';
 END IF;
 IF NEW.response='voy' AND (TG_OP='INSERT' OR OLD.response IS DISTINCT FROM 'voy') THEN
   IF NOT j.is_open THEN RAISE EXCEPTION 'Inscripción cerrada'; END IF;
   IF (SELECT count(*) FROM public.public_jornada_attendees WHERE jornada_id=j.id AND response='voy' AND id<>NEW.id)>=j.capacity THEN
     RAISE EXCEPTION 'Cupos completos';
   END IF;
 END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.get_public_jornada(p_slug text, p_token text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.public_jornadas; a public.public_jornada_attendees; own_alumno uuid;
BEGIN
 SELECT * INTO j FROM public.public_jornadas WHERE slug=p_slug;
 IF NOT FOUND THEN RAISE EXCEPTION 'Jornada inexistente'; END IF;
 IF auth.uid() IS NOT NULL THEN SELECT id INTO own_alumno FROM public.alumnos WHERE user_id=auth.uid() LIMIT 1; END IF;
 SELECT * INTO a FROM public.public_jornada_attendees WHERE jornada_id=j.id AND
   ((p_token ~ '^[a-f0-9]{64}$' AND token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) OR alumno_id=own_alumno) LIMIT 1;
 RETURN jsonb_build_object('title',j.title,'date',j.activity_date,'capacity',j.capacity,'is_open',j.is_open,'requires_arrival',j.requires_arrival,
   'confirmed',(SELECT count(*) FROM public.public_jornada_attendees WHERE jornada_id=j.id AND response='voy'),
   'own',CASE WHEN a.id IS NULL THEN NULL ELSE jsonb_build_object('first_name',a.first_name,'last_name',a.last_name,'phone',a.phone,'response',a.response,
     'arrival_mode',a.arrival_mode,'device',a.device,'sensors',a.sensors,'setup_goal',a.setup_goal) END);
END $$;

-- Wraps the existing submit (same mutex, duplicate and capacity rules) and stores the extra answers on the caller's own row.
CREATE FUNCTION public.submit_public_jornada_details(p_slug text,p_token text,p_first_name text,p_last_name text,p_phone text,p_response text,
  p_arrival_mode text,p_device text DEFAULT NULL,p_sensors text DEFAULT NULL,p_setup_goal text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.public_jornadas; h text; own_alumno uuid;
BEGIN
 IF p_arrival_mode IS NOT NULL AND p_arrival_mode NOT IN ('bici','auto') THEN RAISE EXCEPTION 'Elegí cómo llegás'; END IF;
 IF length(coalesce(p_device,''))>120 OR length(coalesce(p_sensors,''))>200 OR length(coalesce(p_setup_goal,''))>500 THEN RAISE EXCEPTION 'Texto demasiado largo'; END IF;
 IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Enlace personal inválido'; END IF;
 SELECT * INTO j FROM public.public_jornadas WHERE slug=p_slug FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Jornada inexistente'; END IF;
 IF j.requires_arrival AND p_response='voy' AND p_arrival_mode IS NULL THEN RAISE EXCEPTION 'Elegí cómo llegás'; END IF;
 h:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 IF auth.uid() IS NOT NULL THEN SELECT id INTO own_alumno FROM public.alumnos WHERE user_id=auth.uid() LIMIT 1; END IF;
 PERFORM set_config('app.jornada_arrival',coalesce(p_arrival_mode,''),true);
 PERFORM public.submit_public_jornada(p_slug,p_token,p_first_name,p_last_name,p_phone,p_response);
 PERFORM set_config('app.jornada_arrival','',true);
 UPDATE public.public_jornada_attendees SET
   device=nullif(btrim(p_device),''), sensors=nullif(btrim(p_sensors),''), setup_goal=nullif(btrim(p_setup_goal),'')
 WHERE jornada_id=j.id AND (token_hash=h OR alumno_id=own_alumno);
 RETURN public.get_public_jornada(p_slug,p_token);
END $$;
REVOKE ALL ON FUNCTION public.submit_public_jornada_details(text,text,text,text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_public_jornada_details(text,text,text,text,text,text,text,text,text,text) TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_public_jornada_report(p_slug text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Acceso no autorizado'; END IF;
 SELECT jsonb_build_object('jornada',public.get_public_jornada(p_slug), 'attendees',coalesce(jsonb_agg(
 jsonb_build_object('id',a.id,'first_name',a.first_name,'last_name',a.last_name,'phone',a.phone,'response',a.response,'alumno_id',a.alumno_id,'updated_at',a.updated_at,
   'arrival_mode',a.arrival_mode,'device',a.device,'sensors',a.sensors,'setup_goal',a.setup_goal)
 ORDER BY a.created_at) FILTER(WHERE a.id IS NOT NULL),'[]'::jsonb)) INTO result
 FROM public.public_jornadas j LEFT JOIN public.public_jornada_attendees a ON a.jornada_id=j.id WHERE j.slug=p_slug;
 RETURN result;
END $$;
