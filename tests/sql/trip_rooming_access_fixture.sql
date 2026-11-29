-- Disposable fixture only, never load in production. No customer/hotel data exported.
CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz);
CREATE FUNCTION auth.email() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('test.email',true) $$;
ALTER TABLE public.alumnos ADD COLUMN documento text,ADD COLUMN estado text,ADD COLUMN emails_adicionales text[] DEFAULT '{}',ADD COLUMN telefono text,ADD COLUMN created_at timestamptz DEFAULT now();
CREATE FUNCTION public.normalizar_telefono_ar(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(regexp_replace($1,'[^0-9]','','g'),'') $$;
CREATE FUNCTION public.normalizar_nombre(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lower(btrim($1)) $$;
CREATE TABLE public.event_rooms(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event_id uuid NOT NULL REFERENCES public.events(id),package_id uuid,nombre text NOT NULL,capacidad integer NOT NULL,genero text,tipo text,notas text,sort_order integer DEFAULT 0);
GRANT ALL ON public.event_rooms TO authenticated,service_role;
ALTER TABLE public.event_rooms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage event_rooms" ON public.event_rooms FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE POLICY "Alumnos view rooms via own reservation assignment" ON public.event_rooms FOR SELECT TO authenticated USING(false);
CREATE TABLE public.event_room_assignments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),room_id uuid REFERENCES public.event_rooms(id) ON DELETE CASCADE,reservation_id uuid UNIQUE REFERENCES public.event_reservations(id));
GRANT ALL ON public.event_room_assignments TO authenticated,service_role;
ALTER TABLE public.event_room_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_assignment_admin ON public.event_room_assignments FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE TABLE public.reservation_roommates(reservation_id uuid,nombre text,status text);
CREATE FUNCTION public.sync_reservation_package_from_room(uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'TEST: never rewrite commercial package'; END $$;
CREATE FUNCTION public.enforce_event_room_package_consistency() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
CREATE TRIGGER fixture_room_consistency BEFORE INSERT OR UPDATE ON public.event_room_assignments FOR EACH ROW EXECUTE FUNCTION public.enforce_event_room_package_consistency();

-- Exact shipped resolver body; only privileges are changed by the proposed SQL.
CREATE FUNCTION public.resolve_alumno_for_enrollment(_email text,_nombre text,_apellido text,_telefono text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE
 v_email text:=lower(btrim(COALESCE(_email,'')));v_tel text:=public.normalizar_telefono_ar(_telefono);v_full text:=public.normalizar_nombre(_nombre)||' '||public.normalizar_nombre(_apellido);a public.alumnos;
BEGIN
 SELECT * INTO a FROM public.alumnos WHERE COALESCE(estado,'')<>'fusionada' AND (lower(email)=v_email OR EXISTS(SELECT 1 FROM unnest(COALESCE(emails_adicionales,'{}'::text[])) e WHERE lower(e)=v_email)) ORDER BY created_at LIMIT 1;
 IF FOUND THEN RETURN jsonb_build_object('alumno_id',a.id,'match','email','agregar_email_adicional',lower(a.email)<>v_email,'email_principal',a.email); END IF;
 IF v_tel IS NULL THEN RETURN jsonb_build_object('alumno_id',NULL,'match','nuevo','agregar_email_adicional',false); END IF;
 SELECT * INTO a FROM public.alumnos WHERE COALESCE(estado,'')<>'fusionada' AND public.normalizar_telefono_ar(telefono)=v_tel AND public.normalizar_nombre(nombre)||' '||public.normalizar_nombre(apellido)=v_full ORDER BY created_at LIMIT 1;
 IF FOUND THEN RETURN jsonb_build_object('alumno_id',a.id,'match','telefono_nombre','agregar_email_adicional',true,'email_principal',a.email); END IF;
 SELECT * INTO a FROM public.alumnos WHERE COALESCE(estado,'')<>'fusionada' AND public.normalizar_telefono_ar(telefono)=v_tel ORDER BY created_at LIMIT 1;
 IF FOUND THEN RETURN jsonb_build_object('alumno_id',NULL,'match','posible_duplicado','agregar_email_adicional',false,'posible_duplicado_alumno_id',a.id,'posible_duplicado_nombre',btrim(COALESCE(a.nombre,'')||' '||COALESCE(a.apellido,'')),'telefono_normalizado',v_tel); END IF;
 RETURN jsonb_build_object('alumno_id',NULL,'match','nuevo','agregar_email_adicional',false);
END $$;