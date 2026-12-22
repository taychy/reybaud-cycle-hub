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

-- La acreditación puede anularse después de la toma. Revisar la seña vigente y el permiso
-- en el último paso, tanto para el servidor como para el retorno con enlace privado.
CREATE OR REPLACE FUNCTION public.trip_ad_ready_for_delivery(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
SELECT EXISTS (
 SELECT 1
 FROM public.trip_ad_conversions c
 JOIN public.events e ON e.id=c.event_id
 JOIN public.trip_assisted_bookings b ON b.id=c.booking_id AND b.event_id=c.event_id
 JOIN public.trip_assisted_reservations tr ON tr.booking_id=b.id
 JOIN public.event_reservations r ON r.id=tr.reservation_id AND r.event_id=c.event_id
 WHERE c.id=p_id AND c.capi_status='retenido' AND c.capi_sent_at IS NULL AND c.consent='granted'
   AND e.metadata->'ad_measurement'->>'enabled'='true'
   AND e.metadata->'ad_measurement'->>'modality'=c.modality
   AND c.occurred_at >= (e.metadata->'ad_measurement'->>'since')::timestamptz
   AND r.cancelled_at IS NULL AND r.estado IS DISTINCT FROM 'cancelada'
   AND (
     (c.event_name='reservation_created' AND c.meta_event_id='reserva.'||b.id::text)
     OR (c.event_name='purchase' AND r.id=c.reservation_id AND c.meta_event_id='purchase.'||r.id::text
         AND c.value>0
         AND EXISTS (
           SELECT 1 FROM public.reservation_installments i
           WHERE i.reservation_id=r.id AND i.installment_type='sena'
           GROUP BY i.reservation_id
           HAVING sum(i.amount)=c.value AND count(*)=count(*) FILTER (
             WHERE i.status='pagada' AND coalesce(i.condoned_amount,0)=0
               AND coalesce(i.paid_amount,0)>=i.amount AND upper(i.currency)=c.currency)
         )
         AND c.value<=(
           SELECT coalesce(sum(coalesce(p.obligation_amount_contract,p.equivalent_amount_event_currency,p.amount)),0)
           FROM public.reservation_payments p
           WHERE p.reservation_id=r.id AND p.status='validado' AND p.anulado_at IS NULL
             AND (p.installment_id IS NULL OR EXISTS (
               SELECT 1 FROM public.reservation_installments i WHERE i.id=p.installment_id
                 AND i.reservation_id=r.id AND i.installment_type='sena'))
         ))
   )
);
$$;
REVOKE ALL ON FUNCTION public.trip_ad_ready_for_delivery(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trip_ad_ready_for_delivery(uuid) TO service_role;

-- Una compra ya enviada por el servidor no vuelve a aparecer al reabrir el enlace.
CREATE OR REPLACE FUNCTION public.get_trip_ad_purchases(p_booking_id uuid,p_secret text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_secret IS NULL OR length(p_secret)<64 OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_bookings
     WHERE id=p_booking_id AND receipt_hash=encode(extensions.digest(p_secret,'sha256'),'hex')) THEN RETURN '[]'::jsonb; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('event_id',c.meta_event_id,'value',c.value,'currency',c.currency,'modality',c.modality,'trip_id',c.event_id))
   FROM public.trip_ad_conversions c JOIN public.trip_assisted_reservations tr ON tr.reservation_id=c.reservation_id
  WHERE tr.booking_id=p_booking_id AND c.event_name='purchase' AND c.consent='granted' AND c.booking_id=p_booking_id
    AND c.capi_claimed_at IS NULL AND public.trip_ad_ready_for_delivery(c.id)
    AND c.occurred_at>now()-interval '7 days'
    AND (c.capi_attempts=0 OR c.occurred_at>now()-interval '46 hours')),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.get_trip_ad_purchases(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trip_ad_purchases(uuid,text) TO anon,authenticated,service_role;
