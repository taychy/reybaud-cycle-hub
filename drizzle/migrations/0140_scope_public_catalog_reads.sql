CREATE OR REPLACE FUNCTION public.can_view_event_catalog(_event_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.events e WHERE e.id = _event_id AND e.is_active = true)
      OR public.has_role(auth.uid(), 'admin'::app_role)
      OR public.is_super_admin(auth.uid())
      OR EXISTS (SELECT 1 FROM public.event_reservations r
                 WHERE r.event_id = _event_id AND r.alumno_id = public.current_alumno_id());
$$;
REVOKE ALL ON FUNCTION public.can_view_event_catalog(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_event_catalog(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_view_plan_catalog(_plan_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.planes p WHERE p.id = _plan_id AND p.activo = true)
      OR public.has_role(auth.uid(), 'admin'::app_role)
      OR public.is_super_admin(auth.uid())
      OR EXISTS (SELECT 1 FROM public.suscripciones s
                 WHERE s.plan_id = _plan_id AND s.alumno_id = public.current_alumno_id());
$$;
REVOKE ALL ON FUNCTION public.can_view_plan_catalog(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_plan_catalog(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "event_packages readable by everyone" ON public.event_packages;
CREATE POLICY "event_packages readable when event visible" ON public.event_packages
  FOR SELECT TO anon, authenticated USING (public.can_view_event_catalog(event_id));

DROP POLICY IF EXISTS "event_addons readable by everyone" ON public.event_addons;
CREATE POLICY "event_addons readable when event visible" ON public.event_addons
  FOR SELECT TO anon, authenticated USING (public.can_view_event_catalog(event_id));

DROP POLICY IF EXISTS "price_stages readable by everyone" ON public.event_package_price_stages;
CREATE POLICY "price_stages readable when event visible" ON public.event_package_price_stages
  FOR SELECT TO anon, authenticated USING (EXISTS (
    SELECT 1 FROM public.event_packages p WHERE p.id = package_id AND public.can_view_event_catalog(p.event_id)));

DROP POLICY IF EXISTS "Anyone can view payment plans" ON public.event_package_payment_plans;
CREATE POLICY "payment plans readable when event visible" ON public.event_package_payment_plans
  FOR SELECT TO anon, authenticated USING (EXISTS (
    SELECT 1 FROM public.event_packages p WHERE p.id = package_id AND public.can_view_event_catalog(p.event_id)));

DROP POLICY IF EXISTS "Anyone can view plan installments" ON public.event_package_payment_plan_installments;
CREATE POLICY "plan installments readable when event visible" ON public.event_package_payment_plan_installments
  FOR SELECT TO anon, authenticated USING (EXISTS (
    SELECT 1 FROM public.event_package_payment_plans pp
    JOIN public.event_packages p ON p.id = pp.package_id
    WHERE pp.id = plan_id AND public.can_view_event_catalog(p.event_id)));

DROP POLICY IF EXISTS "Anyone can view planes_sedes" ON public.planes_sedes;
CREATE POLICY "planes_sedes readable when plan visible" ON public.planes_sedes
  FOR SELECT TO anon, authenticated USING (public.can_view_plan_catalog(plan_id));

DROP POLICY IF EXISTS "Authenticated read class-photos" ON storage.objects;
CREATE POLICY "Coaches/admins read class-photos" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'class-photos' AND (
      public.has_role(auth.uid(), 'coach'::app_role)
      OR public.has_role(auth.uid(), 'admin'::app_role)
      OR public.is_super_admin(auth.uid())));