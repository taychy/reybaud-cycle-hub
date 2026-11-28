CREATE OR REPLACE FUNCTION public._trip_native_checkout_ready(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(public._trip_native_terms_ready(e.id)
 AND e.metadata->'terms_validation'->>'consumer_controls_verified'='true'
 AND coalesce(e.metadata->'terms_validation'->>'source_sha256','') ~ '^[a-fA-F0-9]{64}$'
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['name','tax_id','address','contact']) k WHERE nullif(trim(e.metadata->'terms_validation'->'provider'->>k),'') IS NULL)
 AND e.metadata->'terms_validation'->'insurance'->>'accredited'='true'
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['insurer','policy_number','proof_reference','validity','risks','limits','exclusions']) k WHERE nullif(trim(e.metadata->'terms_validation'->'insurance'->>k),'') IS NULL),false)
 FROM public.events e WHERE e.id=p_event_id $$;
REVOKE ALL ON FUNCTION public._trip_native_checkout_ready(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._trip_native_checkout_ready(uuid) TO service_role;