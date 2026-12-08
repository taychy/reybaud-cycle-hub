REVOKE ALL ON public.marketing_signup_events FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.marketing_signup_events TO authenticated;
GRANT ALL ON public.marketing_signup_events TO service_role;