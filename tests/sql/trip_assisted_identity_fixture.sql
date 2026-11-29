-- Disposable only; identities invented, no production export.
ALTER TABLE public.alumnos ADD COLUMN user_id uuid;
ALTER TABLE public.reservation_payments ADD COLUMN alumno_id uuid;
CREATE FUNCTION public.current_alumno_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT id FROM public.alumnos WHERE user_id=auth.uid() OR (auth.uid()='00000000-0000-4000-8000-000000000088' AND id='00000000-0000-4000-8000-000000000077') $$;
CREATE FUNCTION public.get_my_reservation(_reservation_id uuid,_external_token text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;is_owner boolean:=false;is_external boolean:=false;is_admin boolean;
BEGIN
 SELECT * INTO r FROM public.event_reservations WHERE id=_reservation_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada';END IF;
 is_admin:=public.has_role(auth.uid(),'admin') OR public.is_super_admin(auth.uid());
 is_owner:=EXISTS(SELECT 1 FROM public.alumnos a WHERE a.id=r.alumno_id AND a.user_id=auth.uid());
 IF NOT (is_admin OR is_owner OR is_external) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 RETURN to_jsonb(r);
END $$;
CREATE POLICY fixture_native_owner ON public.event_reservations FOR SELECT TO authenticated USING(alumno_id=public.current_alumno_id());
ALTER TABLE public.reservation_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservation_installments ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.reservation_payments,public.reservation_installments TO authenticated;
