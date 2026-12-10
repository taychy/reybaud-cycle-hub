-- Un caso pertenece a una línea de venta. La cantidad distingue un faltante parcial.
CREATE TABLE public.store_delivery_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.store_orders(id),
  item_id uuid NOT NULL REFERENCES public.store_order_items(id),
  request_id uuid NOT NULL UNIQUE,
  source_exchange uuid UNIQUE REFERENCES public.store_cambios(id),
  kind text NOT NULL CHECK (kind IN ('previo','faltante','incorrecto','danado')),
  quantity integer NOT NULL CHECK (quantity > 0),
  original jsonb NOT NULL,
  requested jsonb,
  outcome text CHECK (outcome IN ('variante_confirmada','entrega_solicitada','entrega_original','entrega_completada','reintegro_registrado','pedido_cancelado')),
  note text,
  actor uuid NOT NULL,
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  replacement_movement uuid REFERENCES public.stock_movements(id)
);
CREATE UNIQUE INDEX store_delivery_one_open ON public.store_delivery_cases(item_id) WHERE outcome IS NULL;
ALTER TABLE public.store_delivery_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_delivery_cases FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.store_delivery_cases TO authenticated;
CREATE POLICY read_delivery_cases ON public.store_delivery_cases FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'deposito') OR EXISTS
  (SELECT 1 FROM public.store_orders o JOIN public.alumnos a ON a.id=o.alumno_id
   WHERE o.id=order_id AND a.user_id=auth.uid())
);

-- La venta ya descontó la variante original. Mantener la reversa vinculada y
-- el nuevo egreso bajo el mismo pedido para que una anulación futura lo reponga.
CREATE FUNCTION public.store_swap_delivery_variant(p_case uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c store_delivery_cases%ROWTYPE; i store_order_items%ROWTYPE; m stock_movements%ROWTYPE; k text; new_move uuid;
BEGIN
  SELECT * INTO STRICT c FROM store_delivery_cases WHERE id=p_case FOR UPDATE;
  IF c.replacement_movement IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO STRICT i FROM store_order_items WHERE id=c.item_id FOR UPDATE;
  IF i.variant_selection IS DISTINCT FROM c.original OR i.quantity<>c.quantity THEN
    RAISE EXCEPTION 'La línea cambió. Revisá el pedido antes de confirmar'; END IF;
  PERFORM store_cambio_correction_product(i.product_id,c.requested);
  k:=_build_variant_key(i.product_id,c.requested);
  IF k IS NULL OR k=_build_variant_key(i.product_id,c.original) THEN RAISE EXCEPTION 'Falta identificar la variante'; END IF;
  SELECT sm.* INTO m FROM stock_movements sm
  WHERE sm.order_id=i.order_id AND sm.product_id=i.product_id AND sm.tipo='egreso'
    AND (sm.order_item_id=i.id OR EXISTS (SELECT 1 FROM store_delivery_cases d WHERE d.item_id=i.id AND d.replacement_movement=sm.id))
    AND sm.variante=_build_variant_key(i.product_id,c.original)
    AND NOT EXISTS (SELECT 1 FROM stock_movements rev WHERE rev.reversa_de_movimiento_id=sm.id)
    FOR UPDATE;
  IF NOT FOUND THEN
    IF EXISTS(SELECT 1 FROM store_orders WHERE id=i.order_id AND status='pendiente_pago_efectivo') AND
       NOT EXISTS(SELECT 1 FROM stock_movements WHERE order_id=i.order_id AND order_item_id=i.id) THEN
      IF _stock_disponible(i.product_id,k)<i.quantity THEN RAISE EXCEPTION 'Stock insuficiente'; END IF;
      -- This status has not committed stock. The existing sale trigger handles the later commitment.
      UPDATE store_order_items SET variant_selection=c.requested WHERE id=i.id;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Falta identificar el egreso original. Revisá el stock de la venta';
  END IF;
  IF m.cantidad<>i.quantity THEN RAISE EXCEPTION 'Revisá el movimiento original de stock'; END IF;
  PERFORM adjust_store_stock(i.product_id,m.variante,m.cantidad,'Cambio antes de entrega: liberar original',i.order_id,auth.uid(),i.id,m.id,true);
  new_move:=adjust_store_stock(i.product_id,k,-m.cantidad,'Cambio antes de entrega: variante acordada',i.order_id,auth.uid(),NULL,NULL,true);
  UPDATE store_order_items SET variant_selection=c.requested WHERE id=i.id;
  UPDATE store_delivery_cases SET replacement_movement=new_move WHERE id=c.id;
END $$;
REVOKE ALL ON FUNCTION public.store_swap_delivery_variant(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.store_open_delivery_case(p_item uuid,p_kind text,p_quantity int,p_variant jsonb,p_request uuid,p_exchange uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i store_order_items%ROWTYPE; o store_orders%ROWTYPE; ex store_cambios%ROWTYPE; previous store_delivery_cases%ROWTYPE; new_id uuid;
BEGIN
  SELECT ord.* INTO STRICT o FROM store_orders ord JOIN store_order_items line ON line.order_id=ord.id WHERE line.id=p_item FOR UPDATE OF ord;
  SELECT * INTO STRICT i FROM store_order_items WHERE id=p_item FOR UPDATE;
  IF auth.uid() IS NULL OR (p_exchange IS NULL AND NOT EXISTS(SELECT 1 FROM alumnos WHERE id=o.alumno_id AND user_id=auth.uid()))
     OR (p_exchange IS NOT NULL AND NOT can_correct_store_cambio()) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
  SELECT * INTO previous FROM store_delivery_cases WHERE request_id=p_request;
  IF FOUND THEN
    IF previous.actor<>auth.uid() OR previous.item_id<>p_item OR previous.kind<>p_kind OR previous.quantity<>p_quantity
      OR previous.requested IS DISTINCT FROM p_variant OR previous.source_exchange IS DISTINCT FROM p_exchange THEN RAISE EXCEPTION 'Solicitud incompatible'; END IF;
    RETURN previous.id;
  END IF;
  IF p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND i.quantity THEN RAISE EXCEPTION 'Revisá la cantidad'; END IF;
  IF p_exchange IS NOT NULL THEN
    SELECT * INTO STRICT ex FROM store_cambios WHERE id=p_exchange FOR UPDATE;
    IF coalesce(ex.order_id,ex.compra_id) IS DISTINCT FROM o.id OR ex.tipo<>'cambio' OR ex.estado NOT IN ('solicitado','aprobado','en_deposito') OR
       ex.recibido_en IS NOT NULL OR ex.preparado_at IS NOT NULL OR ex.stock_devuelto_at IS NOT NULL OR ex.stock_descontado_at IS NOT NULL OR ex.reemplazo_entregado_at IS NOT NULL
       OR p_kind NOT IN ('previo','faltante') THEN RAISE EXCEPTION 'Revisá la venta y sus movimientos físicos'; END IF;
  END IF;
  IF p_kind='previo' THEN
    IF (o.status NOT IN ('pagado','pendiente_pago_efectivo','preparando','enviado','en_camioneta') AND
      NOT (p_exchange IS NOT NULL AND o.status='entregado')) OR i.quantity<>p_quantity
      OR p_variant IS NULL OR p_variant=coalesce(i.variant_selection,'{}') THEN RAISE EXCEPTION 'Revisá el estado y la variante de la línea'; END IF;
    IF EXISTS(SELECT 1 FROM store_products WHERE id=i.product_id AND (no_admite_cambio OR is_combo)) THEN RAISE EXCEPTION 'Esta prenda requiere revisión de administración'; END IF;
    PERFORM store_cambio_correction_product(i.product_id,p_variant);
    IF _build_variant_key(i.product_id,p_variant) IS NOT DISTINCT FROM _build_variant_key(i.product_id,i.variant_selection) THEN
      RAISE EXCEPTION 'Elegí una variante distinta'; END IF;
  ELSIF o.status<>'entregado' OR p_variant IS NOT NULL THEN RAISE EXCEPTION 'El pedido debe estar entregado'; END IF;
  INSERT INTO store_delivery_cases(order_id,item_id,request_id,source_exchange,kind,quantity,original,requested,actor)
    VALUES(o.id,i.id,p_request,p_exchange,p_kind,p_quantity,coalesce(i.variant_selection,'{}'),p_variant,auth.uid()) RETURNING id INTO new_id;
  IF p_exchange IS NOT NULL THEN
    UPDATE store_cambios SET estado='cancelado',cerrado_at=now(),historial=coalesce(historial,'[]')||jsonb_build_array(jsonb_build_object('evento','reclasificado','tipo',p_kind,'caso',new_id,'at',now(),'by',auth.uid())) WHERE id=p_exchange;
  END IF;
  IF p_kind='previo' AND o.status NOT IN ('enviado','en_camioneta') THEN
    PERFORM store_swap_delivery_variant(new_id);
    UPDATE store_delivery_cases SET outcome=CASE WHEN o.status='entregado' THEN 'entrega_solicitada' ELSE 'variante_confirmada' END,
      resolved_at=now(),resolved_by=auth.uid() WHERE id=new_id;
  END IF;
  RETURN new_id;
END $$;

CREATE FUNCTION public.store_resolve_delivery_case(p_case uuid,p_outcome text,p_note text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c store_delivery_cases%ROWTYPE; o store_orders%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'deposito')) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
  SELECT ord.* INTO STRICT o FROM store_orders ord JOIN store_delivery_cases d ON d.order_id=ord.id WHERE d.id=p_case FOR UPDATE OF ord;
  SELECT * INTO STRICT c FROM store_delivery_cases WHERE id=p_case FOR UPDATE;
  IF c.outcome=p_outcome THEN RETURN; END IF;
  IF c.outcome IS NOT NULL OR p_outcome IS NULL OR
    (c.kind='previo' AND (p_outcome NOT IN ('entrega_solicitada','entrega_original') OR o.status NOT IN ('en_camioneta','enviado','listo_retiro'))) OR
    (c.kind<>'previo' AND p_outcome NOT IN ('entrega_completada','reintegro_registrado')) THEN RAISE EXCEPTION 'Resolución inválida'; END IF;
  IF p_outcome='reintegro_registrado' AND (NOT can_correct_store_cambio() OR nullif(trim(p_note),'') IS NULL) THEN RAISE EXCEPTION 'Administración debe indicar la referencia del reintegro'; END IF;
  IF p_outcome='entrega_solicitada' THEN PERFORM store_swap_delivery_variant(c.id); END IF;
  UPDATE store_delivery_cases SET outcome=p_outcome,note=nullif(trim(p_note),''),resolved_by=auth.uid(),resolved_at=now() WHERE id=c.id;
END $$;
REVOKE ALL ON FUNCTION public.store_open_delivery_case(uuid,text,integer,jsonb,uuid,uuid),public.store_resolve_delivery_case(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.store_open_delivery_case(uuid,text,integer,jsonb,uuid,uuid),public.store_resolve_delivery_case(uuid,text,text) TO authenticated;
CREATE FUNCTION public.store_check_delivery_cases() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.status='entregado' AND OLD.status IS DISTINCT FROM NEW.status AND EXISTS
    (SELECT 1 FROM store_delivery_cases WHERE order_id=NEW.id AND kind='previo' AND outcome IS NULL)
    THEN RAISE EXCEPTION 'Confirmá primero qué variante entregaste en Cambios pendientes' USING ERRCODE='PDC01'; END IF;
  IF NEW.status='cancelado' AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE store_delivery_cases SET outcome='pedido_cancelado',resolved_by=auth.uid(),resolved_at=now()
    WHERE order_id=NEW.id AND kind='previo' AND outcome IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER store_check_delivery_cases BEFORE UPDATE OF status ON public.store_orders FOR EACH ROW EXECUTE FUNCTION public.store_check_delivery_cases();

-- Preserve existing post-delivery and preorder workflows. Old clients submitting
-- a transit request also go through the new stock-safe path.
ALTER FUNCTION public.request_cambio_indumentaria(uuid,text,uuid,uuid,jsonb,jsonb,cambio_motivo,text,text[]) RENAME TO store_request_exchange_original;
REVOKE ALL ON FUNCTION public.store_request_exchange_original(uuid,text,uuid,uuid,jsonb,jsonb,cambio_motivo,text,text[]) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.request_cambio_indumentaria(p_producto_id uuid,p_origen_tipo text,p_compra_id uuid,p_preorder_id uuid,p_variante_origen jsonb,p_variante_destino jsonb,p_motivo cambio_motivo,p_comentario text,p_fotos text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE line store_order_items%ROWTYPE; specs jsonb; spec jsonb;
BEGIN
  IF p_variante_destino IS NOT NULL THEN
    SELECT CASE WHEN p_origen_tipo='preorder' AND is_preorder AND preorder_status='abierta' THEN preorder_variants ELSE variants END
      INTO specs FROM store_products WHERE id=p_producto_id;
    FOR spec IN SELECT value FROM jsonb_array_elements(coalesce(specs,'[]')) LOOP
      IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(spec->'options',spec->'values','[]')) opt WHERE opt=p_variante_destino->>coalesce(spec->>'name',spec->>'label')) THEN
        RAISE EXCEPTION 'Completá todos los atributos de la prenda'; END IF;
    END LOOP;
    IF p_origen_tipo='compra' AND EXISTS(SELECT 1 FROM store_orders o JOIN alumnos a ON a.id=o.alumno_id WHERE o.id=p_compra_id AND a.user_id=auth.uid()
      AND o.status IN ('pagado','pendiente_pago_efectivo','preparando','en_camioneta','enviado')) THEN
      SELECT * INTO STRICT line FROM store_order_items WHERE order_id=p_compra_id AND product_id=p_producto_id AND variant_selection=p_variante_origen;
      RETURN store_open_delivery_case(line.id,'previo',line.quantity,p_variante_destino,gen_random_uuid());
    END IF;
  END IF;
  RETURN store_request_exchange_original(p_producto_id,p_origen_tipo,p_compra_id,p_preorder_id,p_variante_origen,p_variante_destino,p_motivo,p_comentario,p_fotos);
END $$;
REVOKE ALL ON FUNCTION public.request_cambio_indumentaria(uuid,text,uuid,uuid,jsonb,jsonb,cambio_motivo,text,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_cambio_indumentaria(uuid,text,uuid,uuid,jsonb,jsonb,cambio_motivo,text,text[]) TO authenticated;

ALTER FUNCTION public.deposito_preparar_reemplazo(uuid,cambio_metodo,uuid,jsonb) RENAME TO store_prepare_exchange_original;
REVOKE ALL ON FUNCTION public.store_prepare_exchange_original(uuid,cambio_metodo,uuid,jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.deposito_preparar_reemplazo(p_cambio_id uuid,p_metodo cambio_metodo,p_producto_id uuid,p_variante jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c store_cambios%ROWTYPE; target uuid; variant jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'deposito')) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
  SELECT * INTO STRICT c FROM store_cambios WHERE id=p_cambio_id FOR UPDATE;
  IF c.preparado_at IS NULL AND c.stock_descontado_at IS NULL AND c.reemplazo_entregado_at IS NULL AND
     coalesce(c.reemplazo_estado::text,'') NOT IN ('enviado','entregado') AND c.correccion_administrativa ? 'producto_reemplazo_id' THEN
    target:=coalesce((c.correccion_administrativa->>'producto_reemplazo_id')::uuid,c.producto_reemplazo_id,c.producto_id);
    variant:=coalesce(c.correccion_administrativa->'variante_destino',c.variante_destino);
    IF p_producto_id IS DISTINCT FROM target OR p_variante IS DISTINCT FROM variant THEN RAISE EXCEPTION 'La prenda debe coincidir con el último reemplazo acordado'; END IF;
    PERFORM store_cambio_correction_product(target,variant);
    UPDATE store_cambios SET producto_reemplazo_id=target,variante_destino=variant WHERE id=c.id;
  END IF;
  RETURN store_prepare_exchange_original(p_cambio_id,p_metodo,p_producto_id,p_variante);
END $$;
REVOKE ALL ON FUNCTION public.deposito_preparar_reemplazo(uuid,cambio_metodo,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.deposito_preparar_reemplazo(uuid,cambio_metodo,uuid,jsonb) TO authenticated;
