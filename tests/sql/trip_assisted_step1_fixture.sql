-- Disposable invented identities only; no production rows, accounts, credentials or invoices.
CREATE TABLE public.user_roles(user_id uuid,role public.app_role);
INSERT INTO public.user_roles VALUES('00000000-0000-4000-8000-000000000001','admin');
CREATE OR REPLACE FUNCTION public.has_role(p_user uuid,p_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_user AND role=p_role) $$;
ALTER TABLE public.alumnos ADD COLUMN nombre_fiscal text,ADD COLUMN documento text;
ALTER TABLE public.reservation_payments ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN anulado_motivo text;
CREATE TABLE public.facturacion_cola (
 id uuid DEFAULT gen_random_uuid(),source text,pago_id text,referencia_tipo text,referencia_id uuid,alumno_id uuid,cliente_nombre text,cliente_cuit text,concepto text,monto numeric,moneda text,segmento text,metodo_pago text,origen_registro text,pagado_at timestamptz,periodo_pago date,periodo_operativo date,ingreso text,auto_estado text DEFAULT 'pendiente',estado text DEFAULT 'pendiente',notas text,updated_at timestamptz,
 UNIQUE(referencia_tipo,referencia_id,pago_id),CHECK(ingreso IN ('automatico','rebuild'))
);
CREATE TABLE auth.users(id uuid,email_confirmed_at timestamptz);
CREATE OR REPLACE FUNCTION public._trip_assisted_identity_link_allowed(n event_reservations,o event_reservations)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid()))
 AND current_setting('app.trip_identity_link',true)=n.id::text AND o.alumno_id IS NULL AND n.alumno_id IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.alumnos a JOIN auth.users u ON u.id=a.user_id WHERE a.id=n.alumno_id AND u.email_confirmed_at IS NOT NULL)
$$;
