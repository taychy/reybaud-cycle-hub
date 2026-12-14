-- Refacturación administrativa: una factura con nota de crédito total se reemplaza por
-- UNA nueva factura con dos ítems. No registra cobros, no toca caja ni reabre la cola.

CREATE TABLE public.factura_refacturaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  factura_origen_id uuid NOT NULL REFERENCES public.facturas(id) ON DELETE RESTRICT,
  nota_credito_id uuid REFERENCES public.notas_credito(id) ON DELETE RESTRICT,
  factura_reemplazo_id uuid REFERENCES public.facturas(id) ON DELETE RESTRICT,
  items jsonb NOT NULL,
  total_centavos bigint NOT NULL CHECK (total_centavos > 0),
  nc_idempotency_key uuid NOT NULL DEFAULT gen_random_uuid(),
  motivo text,
  created_by uuid,
  updated_by uuid,
  reemplazo_creado_por uuid,
  reemplazo_creado_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT factura_refacturaciones_items_dos CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) = 2),
  CONSTRAINT factura_refacturaciones_reemplazo_distinto CHECK (factura_reemplazo_id IS NULL OR factura_reemplazo_id <> factura_origen_id),
  CONSTRAINT factura_refacturaciones_reemplazo_tras_nc CHECK (factura_reemplazo_id IS NULL OR nota_credito_id IS NOT NULL)
);

COMMENT ON TABLE public.factura_refacturaciones IS
  'Vincula factura original, nota de crédito total y una única factura de reemplazo con dos ítems. Solo se escribe por RPC administrativas.';

-- Una sola refacturación por factura original, una sola por NC y una sola por reemplazo.
CREATE UNIQUE INDEX factura_refacturaciones_origen_uidx ON public.factura_refacturaciones (factura_origen_id);
CREATE UNIQUE INDEX factura_refacturaciones_nc_uidx ON public.factura_refacturaciones (nota_credito_id) WHERE nota_credito_id IS NOT NULL;
CREATE UNIQUE INDEX factura_refacturaciones_reemplazo_uidx ON public.factura_refacturaciones (factura_reemplazo_id) WHERE factura_reemplazo_id IS NOT NULL;
-- Segunda barrera: no pueden existir dos facturas de reemplazo para la misma refacturación.
CREATE UNIQUE INDEX facturas_refacturacion_unica_uidx ON public.facturas (referencia_id) WHERE referencia_tipo = 'refacturacion';

GRANT SELECT ON public.factura_refacturaciones TO authenticated;
GRANT ALL ON public.factura_refacturaciones TO service_role;
ALTER TABLE public.factura_refacturaciones ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read refacturaciones" ON public.factura_refacturaciones
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Valida y normaliza los dos ítems: descripción y centavos enteros positivos que suman el total.
CREATE OR REPLACE FUNCTION public._refacturacion_items_validos(p_items jsonb, p_total_centavos bigint)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE
  v_item jsonb; v_out jsonb := '[]'::jsonb; v_sum bigint := 0; v_desc text; v_imp numeric;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) <> 2 THEN
    RAISE EXCEPTION 'La nueva factura debe tener exactamente dos ítems';
  END IF;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_desc := regexp_replace(btrim(coalesce(v_item->>'descripcion', '')), '\s+', ' ', 'g');
    IF char_length(v_desc) < 3 OR char_length(v_desc) > 200 THEN
      RAISE EXCEPTION 'Cada ítem necesita una descripción de entre 3 y 200 caracteres';
    END IF;
    IF jsonb_typeof(v_item->'importe_centavos') <> 'number' THEN
      RAISE EXCEPTION 'El importe de cada ítem debe indicarse en centavos';
    END IF;
    v_imp := (v_item->>'importe_centavos')::numeric;
    IF v_imp <> trunc(v_imp) OR v_imp <= 0 THEN
      RAISE EXCEPTION 'El importe de cada ítem debe ser un número entero de centavos mayor a cero';
    END IF;
    v_sum := v_sum + v_imp::bigint;
    v_out := v_out || jsonb_build_object('descripcion', v_desc, 'importe_centavos', v_imp::bigint);
  END LOOP;
  IF v_sum <> p_total_centavos THEN
    RAISE EXCEPTION 'Los dos ítems deben sumar exactamente el total de la factura original';
  END IF;
  RETURN v_out;
END; $$;
REVOKE ALL ON FUNCTION public._refacturacion_items_validos(jsonb, bigint) FROM PUBLIC, anon, authenticated;

-- Paso 1: preparar (o corregir) los dos ítems. Se puede hacer antes de la nota de crédito.
CREATE OR REPLACE FUNCTION public.admin_prepare_refacturacion(p_factura_id uuid, p_items jsonb, p_motivo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  f public.facturas; r public.factura_refacturaciones;
  v_total bigint; v_items jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  SELECT * INTO f FROM public.facturas WHERE id = p_factura_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Factura no encontrada'; END IF;
  IF f.estado <> 'emitida' OR f.cae IS NULL OR f.numero_comprobante IS NULL OR f.emisor_id IS NULL THEN
    RAISE EXCEPTION 'Solo se puede refacturar una factura emitida con CAE';
  END IF;
  IF f.tipo_comprobante IS NULL OR f.tipo_comprobante NOT IN (1, 6, 11) THEN
    RAISE EXCEPTION 'El tipo de comprobante no admite refacturación';
  END IF;
  IF upper(coalesce(f.moneda, 'ARS')) <> 'ARS' THEN
    RAISE EXCEPTION 'La refacturación está habilitada solo para facturas en pesos';
  END IF;
  IF f.monto IS NULL OR f.monto <= 0 OR round(f.monto, 2) <> f.monto THEN
    RAISE EXCEPTION 'El importe de la factura original no es válido para refacturar';
  END IF;
  v_total := round(f.monto * 100)::bigint;
  v_items := public._refacturacion_items_validos(p_items, v_total);

  -- Solo nota de crédito total: una parcial (emitida o en curso) bloquea el reemplazo.
  IF EXISTS (
    SELECT 1 FROM public.notas_credito n
    WHERE n.factura_origen_id = f.id AND n.estado IN ('procesando', 'enviando', 'emitida')
      AND round(n.monto, 2) <> round(f.monto, 2)
  ) THEN
    RAISE EXCEPTION 'La factura tiene una nota de crédito parcial: el reemplazo requiere una nota de crédito total';
  END IF;

  SELECT * INTO r FROM public.factura_refacturaciones WHERE factura_origen_id = f.id FOR UPDATE;
  IF FOUND THEN
    IF r.factura_reemplazo_id IS NOT NULL THEN
      RAISE EXCEPTION 'Esta factura ya tiene su factura de reemplazo: los ítems no se pueden cambiar';
    END IF;
    UPDATE public.factura_refacturaciones
      SET items = v_items, total_centavos = v_total, motivo = nullif(btrim(coalesce(p_motivo, '')), ''),
          updated_by = v_uid, updated_at = now()
      WHERE id = r.id RETURNING * INTO r;
  ELSE
    INSERT INTO public.factura_refacturaciones (factura_origen_id, items, total_centavos, motivo, created_by, updated_by)
    VALUES (f.id, v_items, v_total, nullif(btrim(coalesce(p_motivo, '')), ''), v_uid, v_uid)
    RETURNING * INTO r;
  END IF;

  INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
  VALUES (v_uid, auth.email(), 'admin', 'refacturacion_preparada', 'factura', f.id::text,
    jsonb_build_object('refacturacion_id', r.id, 'items', v_items, 'total_centavos', v_total));

  RETURN to_jsonb(r);
END; $$;

-- Paso 3: crear la ÚNICA factura de reemplazo, solo con la nota de crédito total ya autorizada.
-- Reintentos devuelven la misma factura. No emite: la emisión usa el circuito existente.
CREATE OR REPLACE FUNCTION public.admin_crear_factura_reemplazo(p_refacturacion_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  r public.factura_refacturaciones; f public.facturas; n public.notas_credito;
  v_items jsonb; v_new uuid; v_emitidas int; v_base date;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  SELECT * INTO r FROM public.factura_refacturaciones WHERE id = p_refacturacion_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refacturación no encontrada'; END IF;
  IF r.factura_reemplazo_id IS NOT NULL THEN
    RETURN jsonb_build_object('factura_reemplazo_id', r.factura_reemplazo_id, 'nota_credito_id', r.nota_credito_id, 'already', true);
  END IF;

  SELECT * INTO f FROM public.facturas WHERE id = r.factura_origen_id FOR UPDATE;
  IF f.estado <> 'emitida' OR f.cae IS NULL OR f.emisor_id IS NULL THEN
    RAISE EXCEPTION 'La factura original ya no está emitida con CAE';
  END IF;
  IF round(f.monto * 100)::bigint <> r.total_centavos THEN
    RAISE EXCEPTION 'El importe de la factura original cambió: volvé a preparar los ítems';
  END IF;
  v_items := public._refacturacion_items_validos(r.items, r.total_centavos);

  IF EXISTS (SELECT 1 FROM public.notas_credito x WHERE x.factura_origen_id = f.id AND x.estado IN ('procesando', 'enviando')) THEN
    RAISE EXCEPTION 'Hay una nota de crédito en proceso: esperá a que ARCA la autorice';
  END IF;
  SELECT count(*) INTO v_emitidas FROM public.notas_credito x WHERE x.factura_origen_id = f.id AND x.estado = 'emitida';
  SELECT * INTO n FROM public.notas_credito x
    WHERE x.factura_origen_id = f.id AND x.estado = 'emitida' AND x.cae IS NOT NULL AND x.numero_comprobante IS NOT NULL
      AND round(x.monto, 2) = round(f.monto, 2)
    ORDER BY x.created_at LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_emitidas <> 1 THEN
    RAISE EXCEPTION 'El reemplazo solo se habilita con una nota de crédito total autorizada por ARCA';
  END IF;

  v_base := coalesce(f.fecha_comprobante, (coalesce(f.fecha_emision, f.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires')::date);

  INSERT INTO public.facturas (
    emisor_id, alumno_id, cliente_nombre, cliente_cuit, condicion_fiscal, concepto, monto, moneda,
    estado, referencia_tipo, referencia_id, segmento, metodo_pago, origen_registro, servicio_desde, servicio_hasta
  ) VALUES (
    f.emisor_id, f.alumno_id, f.cliente_nombre, f.cliente_cuit, f.condicion_fiscal,
    (v_items->0->>'descripcion') || ' + ' || (v_items->1->>'descripcion'),
    f.monto, f.moneda, 'sin_factura', 'refacturacion', r.id, f.segmento, f.metodo_pago, 'refacturacion',
    coalesce(f.servicio_desde, date_trunc('month', v_base)::date),
    coalesce(f.servicio_hasta, (date_trunc('month', v_base) + interval '1 month - 1 day')::date)
  ) RETURNING id INTO v_new;

  UPDATE public.factura_refacturaciones
    SET nota_credito_id = n.id, factura_reemplazo_id = v_new, items = v_items,
        reemplazo_creado_por = v_uid, reemplazo_creado_at = now(), updated_by = v_uid, updated_at = now()
    WHERE id = r.id;

  INSERT INTO public.audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
  VALUES (v_uid, auth.email(), 'admin', 'refacturacion_reemplazo_creado', 'factura', f.id::text,
    jsonb_build_object('refacturacion_id', r.id, 'nota_credito_id', n.id, 'factura_reemplazo_id', v_new,
      'items', v_items, 'total_centavos', r.total_centavos));

  RETURN jsonb_build_object('factura_reemplazo_id', v_new, 'nota_credito_id', n.id, 'already', false);
END; $$;

REVOKE ALL ON FUNCTION public.admin_prepare_refacturacion(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_crear_factura_reemplazo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_prepare_refacturacion(uuid, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_crear_factura_reemplazo(uuid) TO authenticated, service_role;
