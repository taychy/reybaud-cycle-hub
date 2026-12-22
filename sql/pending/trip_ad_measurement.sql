-- PENDIENTE DE AUTORIZACIÓN. No aplicado en la base real.
-- Registro interno de medición publicitaria de viajes (genérico por viaje, se activa por evento en
-- events.metadata.ad_measurement = {"enabled":true,"modality":"full|mini","since":"<timestamptz>","public_url":"https://…"}).
-- No modifica pagos, reservas, cuotas ni permisos existentes: solo agrega una tabla, funciones propias y
-- dos triggers AFTER que nunca interrumpen la operación (cualquier error queda como WARNING).

CREATE TABLE IF NOT EXISTS public.trip_ad_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL CHECK (event_name IN ('reservation_created','purchase')),
  meta_event_id text NOT NULL UNIQUE,
  event_id uuid NOT NULL REFERENCES public.events(id),
  modality text,
  booking_id uuid,
  reservation_id uuid,
  value numeric,
  currency text,
  source text NOT NULL CHECK (source IN ('web','mercadopago','administrativo')),
  consent text NOT NULL DEFAULT 'unknown' CHECK (consent IN ('granted','denied','unknown')),
  consent_at timestamptz,
  attribution jsonb NOT NULL DEFAULT '{}'::jsonb,
  public_url text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  capi_status text NOT NULL DEFAULT 'retenido' CHECK (capi_status IN ('retenido','enviado','error','omitido')),
  capi_attempts integer NOT NULL DEFAULT 0,
  capi_last_error text,
  capi_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS trip_ad_conversions_one_purchase ON public.trip_ad_conversions(reservation_id) WHERE event_name='purchase';
CREATE UNIQUE INDEX IF NOT EXISTS trip_ad_conversions_one_booking ON public.trip_ad_conversions(booking_id) WHERE event_name='reservation_created';
ALTER TABLE public.trip_ad_conversions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_ad_conversions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trip_ad_conversions TO authenticated;
GRANT ALL ON public.trip_ad_conversions TO service_role;
DROP POLICY IF EXISTS "Admins read ad conversions" ON public.trip_ad_conversions;
CREATE POLICY "Admins read ad conversions" ON public.trip_ad_conversions AS PERMISSIVE FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin'::public.app_role));

-- Configuración vigente del viaje; NULL = medición apagada.
CREATE OR REPLACE FUNCTION public._trip_ad_config(p_event_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT e.metadata->'ad_measurement' FROM public.events e
   WHERE e.id=p_event_id AND e.metadata->'ad_measurement'->>'enabled'='true' AND e.metadata->'ad_measurement'->>'since' IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public._trip_ad_config(uuid) FROM PUBLIC, anon, authenticated;

-- Lista blanca de campaña/anuncio (espejo de sanitizeAttribution en _shared/trip-ad-measurement.ts).
CREATE OR REPLACE FUNCTION public._trip_ad_clean_attribution(p jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT coalesce(jsonb_object_agg(k, left(trim(v), CASE k WHEN 'fbclid' THEN 500 WHEN 'fbc' THEN 600 WHEN 'ua' THEN 300 ELSE 150 END)),'{}'::jsonb)
    FROM jsonb_each_text(CASE WHEN jsonb_typeof(p)='object' THEN p ELSE '{}'::jsonb END) AS t(k,v)
   WHERE k IN ('utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','campaign_id','adset_id','ad_id',
               'campaign_name','adset_name','ad_name','placement','fbclid','fbp','fbc','ua')
     AND trim(coalesce(v,''))<>'' AND (k IN ('fbclid','fbp','fbc','ua') OR v !~ '@');
$$;
REVOKE ALL ON FUNCTION public._trip_ad_clean_attribution(jsonb) FROM PUBLIC, anon, authenticated;

-- La persona, con su enlace privado, registra la reserva recién creada y su decisión de publicidad.
-- p_consent=false también funciona como retiro: borra la atribución ya guardada de esa reserva.
CREATE OR REPLACE FUNCTION public.record_trip_ad_booking(p_booking_id uuid,p_secret text,p_consent boolean,p_attribution jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b record; cfg jsonb; ev text;
BEGIN
 IF p_secret IS NULL OR length(p_secret)<64 THEN RETURN jsonb_build_object('ok',false); END IF;
 SELECT id,event_id,created_at INTO b FROM public.trip_assisted_bookings
  WHERE id=p_booking_id AND receipt_hash=encode(extensions.digest(p_secret,'sha256'),'hex');
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false); END IF;
 ev:='reserva.'||b.id::text;
 IF p_consent IS DISTINCT FROM true THEN
  UPDATE public.trip_ad_conversions SET consent='denied',consent_at=now(),attribution='{}'::jsonb,
         capi_status=CASE WHEN capi_status='retenido' THEN 'omitido' ELSE capi_status END
   WHERE booking_id=b.id OR reservation_id IN (SELECT reservation_id FROM public.trip_assisted_reservations WHERE booking_id=b.id);
 END IF;
 cfg:=public._trip_ad_config(b.event_id);
 -- Solo reservas nuevas: posteriores a la activación y creadas en las últimas 24 h (nunca históricas).
 IF cfg IS NULL OR b.created_at<(cfg->>'since')::timestamptz OR b.created_at<now()-interval '24 hours' THEN RETURN jsonb_build_object('ok',false); END IF;
 INSERT INTO public.trip_ad_conversions(event_name,meta_event_id,event_id,modality,booking_id,source,consent,consent_at,attribution,public_url,occurred_at,capi_status)
 VALUES('reservation_created',ev,b.event_id,cfg->>'modality',b.id,'web',CASE WHEN p_consent IS TRUE THEN 'granted' ELSE 'denied' END,now(),
        CASE WHEN p_consent IS TRUE THEN public._trip_ad_clean_attribution(p_attribution) ELSE '{}'::jsonb END,cfg->>'public_url',b.created_at,
        CASE WHEN p_consent IS TRUE THEN 'retenido' ELSE 'omitido' END)
 ON CONFLICT DO NOTHING;
 RETURN jsonb_build_object('ok',true,'event_id',ev);
END $$;
REVOKE ALL ON FUNCTION public.record_trip_ad_booking(uuid,text,boolean,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_trip_ad_booking(uuid,text,boolean,jsonb) TO anon,authenticated,service_role;

-- Compra = seña íntegramente acreditada con dinero validado y no anulado. Una sola vez por reserva.
-- Valor = importe de la seña en la moneda del contrato; nunca cuotas ni extras.
CREATE OR REPLACE FUNCTION public._trip_ad_record_purchase(p_reservation_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; cfg jsonb; base record; sena_n integer; sena_ok integer; sena_total numeric; cur text; paid numeric; src text;
BEGIN
 SELECT x.id,x.event_id,x.created_at,x.cancelled_at,x.estado INTO r FROM public.event_reservations x WHERE x.id=p_reservation_id;
 IF NOT FOUND OR r.cancelled_at IS NOT NULL OR coalesce(r.estado,'')='cancelada' THEN RETURN false; END IF;
 cfg:=public._trip_ad_config(r.event_id);
 IF cfg IS NULL OR r.created_at<(cfg->>'since')::timestamptz THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.trip_ad_conversions c WHERE c.reservation_id=r.id AND c.event_name='purchase') THEN RETURN false; END IF;
 SELECT count(*), count(*) FILTER (WHERE i.status='pagada' AND coalesce(i.condoned_amount,0)=0 AND coalesce(i.paid_amount,0)>=i.amount),
        coalesce(sum(i.amount),0), max(i.currency)
   INTO sena_n, sena_ok, sena_total, cur
   FROM public.reservation_installments i WHERE i.reservation_id=r.id AND i.installment_type='sena';
 IF sena_n=0 OR sena_ok<>sena_n OR sena_total<=0 OR cur IS NULL THEN RETURN false; END IF;
 SELECT coalesce(sum(coalesce(p.obligation_amount_contract,p.equivalent_amount_event_currency,p.amount)),0) INTO paid
   FROM public.reservation_payments p WHERE p.reservation_id=r.id AND p.status='validado' AND p.anulado_at IS NULL;
 IF paid<sena_total THEN RETURN false; END IF;
 SELECT CASE WHEN p.mp_payment_id IS NOT NULL THEN 'mercadopago' ELSE 'administrativo' END INTO src
   FROM public.reservation_payments p WHERE p.reservation_id=r.id AND p.status='validado' AND p.anulado_at IS NULL
   ORDER BY p.created_at DESC LIMIT 1;
 SELECT c.consent,c.consent_at,c.attribution,c.booking_id INTO base
   FROM public.trip_assisted_reservations tr JOIN public.trip_ad_conversions c ON c.booking_id=tr.booking_id AND c.event_name='reservation_created'
  WHERE tr.reservation_id=r.id LIMIT 1;
 INSERT INTO public.trip_ad_conversions(event_name,meta_event_id,event_id,modality,booking_id,reservation_id,value,currency,source,consent,consent_at,attribution,public_url,capi_status)
 VALUES('purchase','purchase.'||r.id::text,r.event_id,cfg->>'modality',base.booking_id,r.id,sena_total,upper(cur),coalesce(src,'administrativo'),
        coalesce(base.consent,'unknown'),base.consent_at,coalesce(base.attribution,'{}'::jsonb),cfg->>'public_url',
        CASE WHEN base.consent='granted' THEN 'retenido' ELSE 'omitido' END)
 ON CONFLICT DO NOTHING;
 RETURN true;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'trip ad purchase %: %',p_reservation_id,SQLERRM;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION public._trip_ad_record_purchase(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._trip_ad_purchase_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public._trip_ad_record_purchase(NEW.reservation_id);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._trip_ad_purchase_trg() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zzz_trip_ad_purchase ON public.reservation_installments;
CREATE TRIGGER zzz_trip_ad_purchase AFTER INSERT OR UPDATE ON public.reservation_installments
 FOR EACH ROW WHEN (NEW.installment_type='sena' AND NEW.status='pagada') EXECUTE FUNCTION public._trip_ad_purchase_trg();
DROP TRIGGER IF EXISTS zzz_trip_ad_purchase ON public.reservation_payments;
CREATE TRIGGER zzz_trip_ad_purchase AFTER INSERT OR UPDATE ON public.reservation_payments
 FOR EACH ROW WHEN (NEW.status='validado' AND NEW.anulado_at IS NULL) EXECUTE FUNCTION public._trip_ad_purchase_trg();

-- El navegador de la persona (con su enlace privado y consentimiento vigente) consulta sus compras recientes
-- para informar el mismo identificador que el registro interno.
CREATE OR REPLACE FUNCTION public.get_trip_ad_purchases(p_booking_id uuid,p_secret text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_secret IS NULL OR length(p_secret)<64 OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_bookings
     WHERE id=p_booking_id AND receipt_hash=encode(extensions.digest(p_secret,'sha256'),'hex')) THEN RETURN '[]'::jsonb; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('event_id',c.meta_event_id,'value',c.value,'currency',c.currency,'modality',c.modality,'trip_id',c.event_id))
   FROM public.trip_ad_conversions c JOIN public.trip_assisted_reservations tr ON tr.reservation_id=c.reservation_id
  WHERE tr.booking_id=p_booking_id AND c.event_name='purchase' AND c.consent='granted' AND c.occurred_at>now()-interval '7 days'),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.get_trip_ad_purchases(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trip_ad_purchases(uuid,text) TO anon,authenticated,service_role;
