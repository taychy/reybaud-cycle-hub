-- PENDIENTE. Complemento idempotente de trip_ad_measurement.sql (ya aplicado) para la salida de servidor.
-- No toca pagos, reservas, cuotas ni permisos comerciales. Reversión: trip_ad_capi_dispatch_rollback.sql.

-- Toma de envío: evita que dos ejecuciones simultáneas despachen la misma fila.
ALTER TABLE public.trip_ad_conversions ADD COLUMN IF NOT EXISTS capi_claimed_at timestamptz;

-- Retiro del permiso desde el navegador que originó la reserva. Recibe solo identificadores de hito
-- (reserva.<id> / purchase.<id>), nunca la clave del enlace privado; no devuelve nada (no revela si existen)
-- y solo puede reducir datos: borra la atribución y saca de la cola todo lo de esa reserva. No reactiva.
CREATE OR REPLACE FUNCTION public.revoke_trip_ad_consent(p_event_ids text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_event_ids IS NULL OR cardinality(p_event_ids) NOT BETWEEN 1 AND 50 THEN RETURN; END IF;
 UPDATE public.trip_ad_conversions c
    SET consent='denied', consent_at=now(), attribution='{}'::jsonb, capi_claimed_at=NULL,
        capi_status=CASE WHEN c.capi_status='retenido' THEN 'omitido' ELSE c.capi_status END
  WHERE c.consent<>'denied'
    AND (c.meta_event_id = ANY(p_event_ids)
      OR c.booking_id IN (SELECT x.booking_id FROM public.trip_ad_conversions x
                           WHERE x.meta_event_id = ANY(p_event_ids) AND x.booking_id IS NOT NULL));
END $$;
REVOKE ALL ON FUNCTION public.revoke_trip_ad_consent(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_trip_ad_consent(text[]) TO anon, authenticated, service_role;
