-- Cuenta corriente: un pago de entrega validado en otra moneda que el cargo manual
-- se reconoce en la moneda de la obligación solo cuando la equivalencia queda probada
-- por el tipo de cambio histórico de la lista. No modifica ningún registro ni la caja.
CREATE OR REPLACE FUNCTION public.delivery_payment_cc_equivalence(
  p_moneda text, p_monto numeric, p_ob_monedas text[], p_ob_total numeric,
  p_pg_monedas text[], p_pg_total numeric, p_tc_usd numeric)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $fn$
DECLARE v_ob text; v_conv numeric; v_rev text;
BEGIN
  -- Sin cargos manuales en cuenta corriente, o pago en una moneda de los cargos: sin cambios.
  IF p_ob_monedas IS NULL OR cardinality(p_ob_monedas) = 0 OR p_moneda = ANY (p_ob_monedas) THEN
    RETURN '{}'::jsonb;
  END IF;
  IF cardinality(p_ob_monedas) > 1 THEN v_rev := 'cargos_en_monedas_mixtas';
  ELSE
    v_ob := p_ob_monedas[1];
    IF NOT ((p_moneda = 'ARS' AND v_ob = 'USD') OR (p_moneda = 'USD' AND v_ob = 'ARS')) THEN v_rev := 'par_de_monedas_sin_tipo_de_cambio';
    ELSIF p_tc_usd IS NULL OR p_tc_usd <= 0 THEN v_rev := 'sin_tipo_de_cambio';
    ELSIF p_pg_monedas IS NULL OR cardinality(p_pg_monedas) <> 1 THEN v_rev := 'pagos_en_monedas_mixtas';
    ELSE
      v_conv := CASE WHEN v_ob = 'USD' THEN p_pg_total / p_tc_usd ELSE p_pg_total * p_tc_usd END;
      IF abs(round(v_conv, 2) - COALESCE(p_ob_total, 0)) > 0.01 THEN v_rev := 'monto_no_equivalente'; END IF;
    END IF;
  END IF;
  IF v_rev IS NOT NULL THEN
    RETURN jsonb_build_object('extra', jsonb_build_object('requiere_revision_moneda', true, 'revision_moneda_motivo', v_rev,
      'moneda_obligacion', CASE WHEN cardinality(p_ob_monedas) = 1 THEN p_ob_monedas[1] ELSE 'MIXTA' END));
  END IF;
  v_conv := round(CASE WHEN v_ob = 'USD' THEN p_monto / p_tc_usd ELSE p_monto * p_tc_usd END, 2);
  RETURN jsonb_build_object('monto', v_conv, 'moneda', v_ob, 'extra', jsonb_build_object(
    'conversion_cc', true, 'moneda_original', p_moneda, 'monto_original', p_monto,
    'tipo_cambio', p_tc_usd, 'tipo_cambio_origen', 'delivery_lists.tc_usd',
    'moneda_reconocida', v_ob, 'monto_reconocido', v_conv));
END $fn$;
GRANT EXECUTE ON FUNCTION public.delivery_payment_cc_equivalence(text, numeric, text[], numeric, text[], numeric, numeric) TO anon, authenticated, service_role;

CREATE TEMP TABLE _cc_before ON COMMIT DROP AS SELECT * FROM public.vw_cuenta_corriente_movimientos;

CREATE OR REPLACE VIEW public.vw_cuenta_corriente_movimientos WITH (security_invoker = true) AS
SELECT s.alumno_id,
    COALESCE(s.fecha_inicio, s.created_at::date) AS fecha,
    'cargo_suscripcion'::text AS tipo,
    'Plan: '::text || COALESCE(p.nombre, '—'::text) AS concepto,
    'suscripciones'::text AS fuente_tabla,
    s.id AS fuente_id,
    COALESCE(s.precio_final, s.precio_base, p.precio, 0::numeric) AS debe,
    0::numeric AS haber,
    COALESCE(p.moneda, 'ARS'::text) AS moneda,
    s.estado,
    jsonb_build_object('plan_id', s.plan_id, 'plan_nombre', p.nombre) AS referencia_extra
   FROM suscripciones s
     LEFT JOIN planes p ON p.id = s.plan_id
  WHERE s.cancelada_at IS NULL AND s.estado <> 'cancelada'::text
UNION ALL
 SELECT s.alumno_id,
    (mp.fecha_movimiento AT TIME ZONE 'America/Argentina/Buenos_Aires'::text)::date AS fecha,
    'pago_suscripcion'::text AS tipo,
    ('Pago plan: '::text || COALESCE(p.nombre, '—'::text)) || ' (mercadopago)'::text AS concepto,
    'mp_account_movements'::text AS fuente_tabla,
    mp.id AS fuente_id,
    0::numeric AS debe,
    COALESCE(mp.amount, 0::numeric) AS haber,
    COALESCE(p.moneda, 'ARS'::text) AS moneda,
    s.estado,
    jsonb_build_object('suscripcion_id', s.id, 'plan_id', s.plan_id, 'plan_nombre', p.nombre, 'metodo_pago', 'mercadopago', 'origen_registro', s.origen_registro, 'mp_payment_id', mp.mp_payment_id, 'mp_movement_id', mp.id, 'cuenta_mp_id', mp.cuenta_mp_id, 'notas', s.notas, 'fecha_pago', mp.fecha_movimiento) AS referencia_extra
   FROM mp_account_movements mp
     JOIN suscripciones s ON s.id = mp.suscripcion_id
     LEFT JOIN planes p ON p.id = s.plan_id
  WHERE mp.status = 'approved'::text AND s.cancelada_at IS NULL AND (s.estado = ANY (ARRAY['activa'::text, 'pendiente_verificacion'::text, 'vencida'::text, 'finalizada'::text, 'conciliado'::text])) AND is_subscription_paid(s.id, s.metodo_pago, s.mp_status, s.origen_registro, s.chequeado_admin, s.mp_payment_id)
UNION ALL
 SELECT s.alumno_id,
    COALESCE(
        CASE
            WHEN s.origen_registro = ANY (ARRAY['automatico'::text, 'cargado_admin'::text]) THEN s.fecha_inicio
            ELSE NULL::date
        END, s.updated_at::date) AS fecha,
    'pago_suscripcion'::text AS tipo,
    ('Pago plan: '::text || COALESCE(p.nombre, '—'::text)) ||
        CASE
            WHEN s.metodo_pago = 'saldo_a_favor'::text AND (EXISTS ( SELECT 1
               FROM cuenta_ajustes ca
              WHERE ca.tipo = 'credito'::text AND ca.aplicado_a_fuente_tabla = 'suscripciones'::text AND ca.aplicado_a_fuente_id = s.id)) THEN ' (saldo a favor aplicado)'::text
            WHEN s.metodo_pago IS NOT NULL AND s.metodo_pago <> 'pendiente'::text THEN (' ('::text || s.metodo_pago) || ')'::text
            ELSE ''::text
        END AS concepto,
    'suscripciones'::text AS fuente_tabla,
    s.id AS fuente_id,
    0::numeric AS debe,
        CASE
            WHEN s.metodo_pago = 'saldo_a_favor'::text AND (EXISTS ( SELECT 1
               FROM cuenta_ajustes ca
              WHERE ca.tipo = 'credito'::text AND ca.aplicado_a_fuente_tabla = 'suscripciones'::text AND ca.aplicado_a_fuente_id = s.id)) THEN 0::numeric
            ELSE COALESCE(s.precio_final, s.precio_base, p.precio, 0::numeric)
        END AS haber,
    COALESCE(p.moneda, 'ARS'::text) AS moneda,
    s.estado,
    jsonb_build_object('plan_id', s.plan_id, 'plan_nombre', p.nombre, 'metodo_pago', s.metodo_pago, 'origen_registro', s.origen_registro, 'mp_payment_id', s.mp_payment_id, 'cuenta_mp_id', s.cuenta_mp_id, 'notas', s.notas, 'fecha_pago', s.fecha_inicio) AS referencia_extra
   FROM suscripciones s
     LEFT JOIN planes p ON p.id = s.plan_id
  WHERE s.cancelada_at IS NULL AND (s.estado = ANY (ARRAY['activa'::text, 'pendiente_verificacion'::text, 'vencida'::text, 'finalizada'::text, 'conciliado'::text])) AND is_subscription_paid(s.id, s.metodo_pago, s.mp_status, s.origen_registro, s.chequeado_admin, s.mp_payment_id) AND NOT (EXISTS ( SELECT 1
           FROM mp_account_movements mp2
          WHERE mp2.suscripcion_id = s.id AND mp2.status = 'approved'::text))
UNION ALL
 SELECT er.alumno_id,
    COALESCE(er.confirmed_at::date, er.created_at::date) AS fecha,
    'cargo_reserva'::text AS tipo,
    COALESCE(e.title, 'Evento'::text) ||
        CASE
            WHEN er.package_nombre_snapshot IS NOT NULL THEN ' — '::text || er.package_nombre_snapshot
            ELSE ''::text
        END AS concepto,
    'event_reservations'::text AS fuente_tabla,
    er.id AS fuente_id,
    COALESCE(er.amount_total, er.price_snapshot, er.monto, 0::numeric) AS debe,
    0::numeric AS haber,
    COALESCE(er.currency_snapshot, er.moneda, e.currency, 'ARS'::text) AS moneda,
    er.reservation_status AS estado,
    jsonb_build_object('event_id', er.event_id, 'event_title', e.title, 'package_id', er.package_id, 'amount_total', er.amount_total, 'amount_paid', er.amount_paid, 'balance_due', er.balance_due, 'payment_plan_id', er.payment_plan_id) AS referencia_extra
   FROM event_reservations er
     LEFT JOIN events e ON e.id = er.event_id
  WHERE er.alumno_id IS NOT NULL AND er.cancelled_at IS NULL AND COALESCE(er.reservation_status, 'pendiente'::text) <> 'cancelada'::text
UNION ALL
 SELECT COALESCE(rp.alumno_id, er.alumno_id) AS alumno_id,
    COALESCE(rp.payment_date, rp.created_at::date) AS fecha,
    'pago_reserva'::text AS tipo,
    ('Pago '::text || COALESCE(e.title, 'Evento'::text)) ||
        CASE
            WHEN rp.payment_method IS NOT NULL THEN (' ('::text || rp.payment_method) || ')'::text
            ELSE ''::text
        END AS concepto,
    'reservation_payments'::text AS fuente_tabla,
    rp.id AS fuente_id,
    0::numeric AS debe,
    COALESCE(rp.equivalent_amount_event_currency, rp.amount, 0::numeric) AS haber,
    COALESCE(rp.event_currency, rp.currency, 'ARS'::text) AS moneda,
    rp.status AS estado,
    jsonb_build_object('reservation_id', rp.reservation_id, 'event_id', er.event_id, 'event_title', e.title, 'payment_method', rp.payment_method, 'installment_id', rp.installment_id, 'installment_number', rp.installment_number, 'original_amount', rp.original_amount, 'original_currency', rp.original_currency, 'cuenta_mp_id', rp.cuenta_mp_id, 'referencia_externa', rp.payment_reference, 'comprobante_url', rp.proof_url, 'notas', rp.notes, 'fecha_pago', rp.payment_date) AS referencia_extra
   FROM reservation_payments rp
     LEFT JOIN event_reservations er ON er.id = rp.reservation_id
     LEFT JOIN events e ON e.id = er.event_id
  WHERE COALESCE(rp.alumno_id, er.alumno_id) IS NOT NULL AND rp.status = 'validado'::text AND rp.anulado_at IS NULL
UNION ALL
 SELECT sp.alumno_id,
    sp.created_at::date AS fecha,
    'cargo_preventa'::text AS tipo,
    'Preventa: '::text || COALESCE(sp.producto_nombre, '—'::text) AS concepto,
    'store_preorders'::text AS fuente_tabla,
    sp.id AS fuente_id,
    COALESCE(sp.precio_total, sp.precio_unitario * COALESCE(sp.cantidad, 1)::numeric, 0::numeric) AS debe,
    0::numeric AS haber,
    COALESCE(sp.moneda, 'ARS'::text) AS moneda,
    sp.estado,
    jsonb_build_object('product_id', sp.product_id, 'producto_nombre', sp.producto_nombre, 'cantidad', sp.cantidad, 'variante', sp.variante, 'sena_monto', sp.sena_monto, 'saldo_pendiente', sp.saldo_pendiente, 'estado_pago_sena', sp.estado_pago_sena) AS referencia_extra
   FROM store_preorders sp
  WHERE sp.alumno_id IS NOT NULL AND sp.cancelada_at IS NULL AND COALESCE(sp.estado, ''::text) <> 'cancelada'::text
UNION ALL
 SELECT sp.alumno_id,
    COALESCE(sp.sena_pagada_at::date, sp.updated_at::date) AS fecha,
    'pago_preventa'::text AS tipo,
    ('Seña preventa: '::text || COALESCE(sp.producto_nombre, '—'::text)) ||
        CASE
            WHEN sp.forma_pago_sena IS NOT NULL THEN (' ('::text || sp.forma_pago_sena) || ')'::text
            ELSE ''::text
        END AS concepto,
    'store_preorders'::text AS fuente_tabla,
    sp.id AS fuente_id,
    0::numeric AS debe,
    COALESCE(sp.sena_monto, 0::numeric) AS haber,
    COALESCE(sp.moneda, 'ARS'::text) AS moneda,
    'sena_pagada'::text AS estado,
    jsonb_build_object('product_id', sp.product_id, 'producto_nombre', sp.producto_nombre, 'forma_pago_sena', sp.forma_pago_sena, 'mp_payment_id', sp.mp_payment_id, 'cuenta_mp_id', sp.cuenta_mp_id, 'notas', sp.notas, 'fecha_pago', sp.sena_pagada_at, 'tipo_pago', 'sena') AS referencia_extra
   FROM store_preorders sp
  WHERE sp.alumno_id IS NOT NULL AND sp.cancelada_at IS NULL AND (sp.estado_pago_sena = ANY (ARRAY['pagado'::text, 'aprobado'::text, 'pagada'::text, 'confirmada'::text])) AND COALESCE(sp.sena_monto, 0::numeric) > 0::numeric
UNION ALL
 SELECT sp.alumno_id,
    COALESCE(sp.entregada_at::date, sp.updated_at::date) AS fecha,
    'pago_preventa'::text AS tipo,
    'Saldo final preventa: '::text || COALESCE(sp.producto_nombre, '—'::text) AS concepto,
    'store_preorders'::text AS fuente_tabla,
    sp.id AS fuente_id,
    0::numeric AS debe,
    GREATEST(COALESCE(sp.precio_total, 0::numeric) - COALESCE(sp.sena_monto, 0::numeric), 0::numeric) AS haber,
    COALESCE(sp.moneda, 'ARS'::text) AS moneda,
    COALESCE(sp.estado, 'completada'::text) AS estado,
    jsonb_build_object('product_id', sp.product_id, 'producto_nombre', sp.producto_nombre, 'cuenta_mp_id', sp.cuenta_mp_id, 'fecha_pago', sp.entregada_at, 'tipo_pago', 'saldo_final') AS referencia_extra
   FROM store_preorders sp
  WHERE sp.alumno_id IS NOT NULL AND sp.cancelada_at IS NULL AND COALESCE(sp.saldo_pendiente, 0::numeric) <= 0::numeric AND COALESCE(sp.precio_total, 0::numeric) > COALESCE(sp.sena_monto, 0::numeric)
UNION ALL
 SELECT so.alumno_id,
    so.created_at::date AS fecha,
    'cargo_tienda'::text AS tipo,
    'Tienda — Orden #'::text || COALESCE(so.order_number::text, so.id::text) AS concepto,
    'store_orders'::text AS fuente_tabla,
    so.id AS fuente_id,
    COALESCE(so.total, 0::numeric) AS debe,
    0::numeric AS haber,
    COALESCE(so.currency, 'ARS'::text) AS moneda,
    so.status AS estado,
    jsonb_build_object('order_number', so.order_number, 'metodo_pago', so.metodo_pago, 'mp_payment_id', so.mp_payment_id) AS referencia_extra
   FROM store_orders so
  WHERE so.alumno_id IS NOT NULL AND (COALESCE(so.status, ''::text) <> ALL (ARRAY['cancelada'::text, 'cancelado'::text])) AND so.cancelled_at IS NULL
UNION ALL
 SELECT so.alumno_id,
    COALESCE(so.pagado_at::date, so.updated_at::date) AS fecha,
    'pago_tienda'::text AS tipo,
    ('Pago tienda — Orden #'::text || COALESCE(so.order_number::text, so.id::text)) ||
        CASE
            WHEN so.metodo_pago IS NOT NULL THEN (' ('::text || so.metodo_pago) || ')'::text
            ELSE ''::text
        END AS concepto,
    'store_orders'::text AS fuente_tabla,
    so.id AS fuente_id,
    0::numeric AS debe,
    COALESCE(so.total, 0::numeric) AS haber,
    COALESCE(so.currency, 'ARS'::text) AS moneda,
    so.status AS estado,
    jsonb_build_object('order_number', so.order_number, 'metodo_pago', so.metodo_pago, 'mp_payment_id', so.mp_payment_id, 'cuenta_mp_id', so.cuenta_mp_id, 'referencia_externa', so.mp_external_reference, 'notas', so.notes, 'fecha_pago', so.pagado_at) AS referencia_extra
   FROM store_orders so
  WHERE so.alumno_id IS NOT NULL AND NOT (EXISTS ( SELECT 1
           FROM cuenta_ajustes ca2
          WHERE ca2.tipo = 'credito'::text AND ca2.aplicado_a_fuente_tabla = 'store_orders'::text AND ca2.aplicado_a_fuente_id = so.id)) AND (so.pagado_at IS NOT NULL OR (so.status = ANY (ARRAY['pagada'::text, 'pagado'::text, 'completada'::text, 'entregada'::text])))
UNION ALL
 SELECT ca.alumno_id,
    ca.fecha,
    'ajuste_cargo'::text AS tipo,
    ca.concepto,
    'cuenta_ajustes'::text AS fuente_tabla,
    ca.id AS fuente_id,
    ca.monto AS debe,
    0::numeric AS haber,
    ca.moneda,
    'registrado'::text AS estado,
    jsonb_build_object('notas', ca.notas, 'created_by', ca.created_by, 'medio_pago', ca.medio_pago, 'cuenta_mp_id', ca.cuenta_mp_id, 'referencia_externa', ca.referencia_externa) AS referencia_extra
   FROM cuenta_ajustes ca
  WHERE ca.tipo = 'cargo'::text
UNION ALL
 SELECT ca.alumno_id,
    ca.fecha,
    'ajuste_credito'::text AS tipo,
    ca.concepto ||
        CASE
            WHEN ca.aplicado_a_fuente_tabla = ANY (ARRAY['suscripciones'::text, 'event_reservations'::text]) THEN ' — aplicado'::text
            ELSE ''::text
        END AS concepto,
    COALESCE(ca.aplicado_a_fuente_tabla, 'cuenta_ajustes'::text) AS fuente_tabla,
    COALESCE(ca.aplicado_a_fuente_id, ca.id) AS fuente_id,
    0::numeric AS debe,
        CASE
            WHEN ca.aplicado_a_fuente_tabla = 'suscripciones'::text AND (EXISTS ( SELECT 1
               FROM suscripciones su
              WHERE su.id = ca.aplicado_a_fuente_id AND su.cancelada_at IS NULL AND COALESCE(su.metodo_pago, ''::text) <> 'saldo_a_favor'::text)) THEN 0::numeric
            WHEN ca.aplicado_a_fuente_tabla = 'event_reservations'::text AND (EXISTS ( SELECT 1
               FROM reservation_payments rp
              WHERE rp.reservation_id = ca.aplicado_a_fuente_id AND rp.anulado_at IS NULL AND rp.status = 'validado'::text AND rp.notes ~~* (('%'::text || ca.id::text) || '%'::text))) THEN 0::numeric
            ELSE ca.monto
        END AS haber,
    ca.moneda,
    'registrado'::text AS estado,
    jsonb_build_object('notas', ca.notas, 'created_by', ca.created_by, 'medio_pago', ca.medio_pago, 'cuenta_mp_id', ca.cuenta_mp_id, 'referencia_externa', ca.referencia_externa, 'aplicado_a_fuente_tabla', ca.aplicado_a_fuente_tabla, 'aplicado_a_fuente_id', ca.aplicado_a_fuente_id) AS referencia_extra
   FROM cuenta_ajustes ca
  WHERE ca.tipo = 'credito'::text
UNION ALL
 SELECT pi.alumno_id,
    pi.created_at::date AS fecha,
    'pago_imputacion'::text AS tipo,
    'Aplicación de saldo disponible'::text AS concepto,
    'pagos_imputaciones'::text AS fuente_tabla,
    pi.id AS fuente_id,
    0::numeric AS debe,
        CASE
            WHEN pi.pago_origen_tipo = 'mp_movement'::text THEN LEAST(pi.monto, GREATEST(0::numeric, (( SELECT COALESCE(sum(p2.monto), 0::numeric) AS "coalesce"
               FROM pagos_imputaciones p2
              WHERE p2.pago_origen_tipo = pi.pago_origen_tipo AND p2.pago_origen_id = pi.pago_origen_id AND p2.anulado_at IS NULL AND ((ROW(p2.created_at, p2.id) <= ROW(pi.created_at, pi.id))))) - GREATEST(0::numeric, pago_monto_reconocido_cc(pi.pago_origen_tipo, pi.pago_origen_id) + pago_monto_imputado(pi.pago_origen_tipo, pi.pago_origen_id) - pago_monto_bruto(pi.pago_origen_tipo, pi.pago_origen_id))))
            ELSE pi.monto
        END AS haber,
    pi.moneda,
    'imputado'::text AS estado,
    jsonb_build_object('pago_origen_tipo', pi.pago_origen_tipo, 'pago_origen_id', pi.pago_origen_id, 'obligacion_tipo', pi.obligacion_tipo, 'obligacion_id', pi.obligacion_id, 'metadata', pi.metadata) AS referencia_extra
   FROM pagos_imputaciones pi
  WHERE pi.anulado_at IS NULL
UNION ALL
 SELECT dli.alumno_id,
    COALESCE(dl.fecha_entrega, dli.created_at::date) AS fecha,
    'cargo_entrega'::text AS tipo,
    ((('Entrega — '::text || COALESCE(dl.titulo, '—'::text)) || ' — '::text) || dli.producto) ||
        CASE
            WHEN COALESCE(dli.variante, ''::text) <> ''::text THEN (' ('::text || dli.variante) || ')'::text
            ELSE ''::text
        END AS concepto,
    'delivery_list_items'::text AS fuente_tabla,
    dli.id AS fuente_id,
    round(dli.precio_venta * COALESCE(dli.cantidad, 1::numeric), 2) AS debe,
    0::numeric AS haber,
    COALESCE(dli.moneda, 'ARS'::text) AS moneda,
        CASE
            WHEN dli.preparado THEN 'entregado'::text
            ELSE 'pendiente'::text
        END AS estado,
    jsonb_build_object('list_id', dli.list_id, 'list_title', dl.titulo, 'item_id', dli.id, 'producto', dli.producto, 'variante', dli.variante, 'cantidad', dli.cantidad, 'precio_unitario', dli.precio_venta, 'cliente_nombre', dli.cliente_nombre, 'alumno_id', dli.alumno_id, 'preparado', dli.preparado, 'fecha_entrega', dl.fecha_entrega, 'notas', dli.notas, 'source_type', dli.source_type) AS referencia_extra
   FROM delivery_list_items dli
     JOIN delivery_lists dl ON dl.id = dli.list_id
  WHERE dli.alumno_id IS NOT NULL AND COALESCE(dli.precio_venta, 0::numeric) > 0::numeric AND dli.source_order_id IS NULL AND dli.source_preorder_id IS NULL AND (COALESCE(dli.source_type, 'manual'::text) <> ALL (ARRAY['store_order'::text, 'store_preorder'::text, 'preventa'::text, 'orden_tienda'::text])) AND COALESCE(dl.estado, ''::text) <> 'cancelada'::text
UNION ALL
 SELECT dlp.alumno_id,
    COALESCE(dlp.validado_at::date, dlp.created_at::date) AS fecha,
    'pago_entrega'::text AS tipo,
    ('Pago entrega — '::text || COALESCE(dl.titulo, '—'::text)) ||
        CASE
            WHEN dlp.forma_pago IS NOT NULL THEN (' ('::text || dlp.forma_pago) || ')'::text
            ELSE ''::text
        END AS concepto,
    'delivery_list_payments'::text AS fuente_tabla,
    dlp.id AS fuente_id,
    0::numeric AS debe,
    COALESCE((eq.e ->> 'monto')::numeric, COALESCE(dlp.monto, 0::numeric)) AS haber,
    COALESCE(eq.e ->> 'moneda', COALESCE(dlp.moneda, 'ARS'::text)) AS moneda,
    'validado'::text AS estado,
    jsonb_build_object('list_id', dlp.list_id, 'list_title', dl.titulo, 'cliente_nombre', dlp.cliente_nombre, 'alumno_id', dlp.alumno_id, 'forma_pago', dlp.forma_pago, 'medio_pago', dlp.forma_pago, 'comprobante_path', dlp.comprobante_path, 'notas', dlp.notas, 'cargado_por_nombre', dlp.cargado_por_nombre, 'origen', dlp.origen, 'fecha_pago', COALESCE(dlp.validado_at, dlp.created_at), 'created_at', dlp.created_at, 'validado', dlp.validado, 'validado_at', dlp.validado_at, 'validado_notas', dlp.validado_notas) || COALESCE(eq.e -> 'extra', '{}'::jsonb) AS referencia_extra
   FROM delivery_list_payments dlp
     JOIN delivery_lists dl ON dl.id = dlp.list_id
     LEFT JOIN LATERAL ( SELECT array_agg(DISTINCT COALESCE(i.moneda, 'ARS'::text)) AS mons, sum(round(i.precio_venta * COALESCE(i.cantidad, 1::numeric), 2)) AS total
           FROM delivery_list_items i
          WHERE i.list_id = dlp.list_id AND i.alumno_id = dlp.alumno_id AND i.alumno_id IS NOT NULL AND COALESCE(i.precio_venta, 0::numeric) > 0::numeric AND i.source_order_id IS NULL AND i.source_preorder_id IS NULL AND (COALESCE(i.source_type, 'manual'::text) <> ALL (ARRAY['store_order'::text, 'store_preorder'::text, 'preventa'::text, 'orden_tienda'::text])) AND COALESCE(dl.estado, ''::text) <> 'cancelada'::text) ob ON true
     LEFT JOIN LATERAL ( SELECT array_agg(DISTINCT COALESCE(p2.moneda, 'ARS'::text)) AS mons, sum(COALESCE(p2.monto, 0::numeric)) AS total
           FROM delivery_list_payments p2
          WHERE p2.list_id = dlp.list_id AND p2.alumno_id = dlp.alumno_id AND p2.validado = true AND p2.rechazado IS DISTINCT FROM true) pg ON true
     CROSS JOIN LATERAL ( SELECT public.delivery_payment_cc_equivalence(COALESCE(dlp.moneda, 'ARS'::text), COALESCE(dlp.monto, 0::numeric), ob.mons, ob.total, pg.mons, pg.total, dl.tc_usd) AS e) eq
  WHERE dlp.alumno_id IS NOT NULL AND dlp.validado = true AND dlp.rechazado IS DISTINCT FROM true
UNION ALL
 SELECT d.alumno_id,
    d.fecha,
    'devolucion'::text AS tipo,
    ('Devolución — '::text || COALESCE(d.motivo, 'reintegro'::text)) ||
        CASE
            WHEN e.title IS NOT NULL THEN ' — '::text || e.title
            ELSE ''::text
        END AS concepto,
    'devoluciones'::text AS fuente_tabla,
    d.id AS fuente_id,
    d.monto AS debe,
    0::numeric AS haber,
    d.moneda,
    'devuelto'::text AS estado,
    jsonb_build_object('medio_pago', d.metodo, 'referencia_externa', d.referencia, 'mp_payment_id', mp.mp_payment_id, 'mp_movement_id', d.mp_movement_id, 'cuenta_mp_id', d.cuenta_mp_id, 'reservation_id', d.reservation_id, 'reservation_payment_id', d.reservation_payment_id, 'suscripcion_id', d.suscripcion_id, 'store_order_id', d.store_order_id, 'store_order_number', so2.order_number, 'evento_nombre', e.title, 'motivo', d.motivo, 'notas', d.notas, 'fecha_pago', d.fecha) AS referencia_extra
   FROM devoluciones d
     LEFT JOIN mp_account_movements mp ON mp.id = d.mp_movement_id
     LEFT JOIN event_reservations er ON er.id = d.reservation_id
     LEFT JOIN events e ON e.id = er.event_id
     LEFT JOIN store_orders so2 ON so2.id = d.store_order_id
UNION ALL
 SELECT er.alumno_id,
    d.paid_at AS fecha,
    'pago_directo_reemplazo'::text AS tipo,
    'Pago directo al titular anterior — '::text || COALESCE(e.title, 'Evento'::text) AS concepto,
    'event_reservations'::text AS fuente_tabla,
    d.replacement_reservation_id AS fuente_id,
    0::numeric AS debe,
    d.amount AS haber,
    COALESCE(d.currency, er.currency_snapshot, 'ARS'::text) AS moneda,
    d.status AS estado,
    jsonb_build_object('direct_payment_id', d.id, 'transfer_id', d.transfer_id, 'caja_reybaud', 0, 'original_reservation_id', d.original_reservation_id, 'notas', d.notes) AS referencia_extra
   FROM reservation_transfer_direct_payments d
     JOIN event_reservations er ON er.id = d.replacement_reservation_id
     LEFT JOIN events e ON e.id = er.event_id
  WHERE d.status = 'confirmed'::text AND er.alumno_id IS NOT NULL
UNION ALL
 SELECT er.alumno_id,
    d.paid_at AS fecha,
    'reintegro_directo_recibido'::text AS tipo,
    'Reintegro recibido del reemplazante — '::text || COALESCE(e.title, 'Evento'::text) AS concepto,
    'event_reservations'::text AS fuente_tabla,
    d.original_reservation_id AS fuente_id,
    d.amount AS debe,
    0::numeric AS haber,
    COALESCE(d.currency, er.currency_snapshot, 'ARS'::text) AS moneda,
    d.status AS estado,
    jsonb_build_object('direct_payment_id', d.id, 'transfer_id', d.transfer_id, 'caja_reybaud', 0, 'replacement_reservation_id', d.replacement_reservation_id, 'notas', d.notes) AS referencia_extra
   FROM reservation_transfer_direct_payments d
     JOIN event_reservations er ON er.id = d.original_reservation_id
     LEFT JOIN events e ON e.id = er.event_id
  WHERE d.status = 'confirmed'::text AND er.alumno_id IS NOT NULL;

DO $t$
DECLARE
  f CONSTANT text := 'public.delivery_payment_cc_equivalence';
  pablo CONSTANT uuid := 'ec76c4a4-1e19-4a9f-b31c-748cba5a55f6';
  pay CONSTANT uuid := '542d8430-566f-4aa7-8c70-af4f9eb808c1';
  e jsonb; n1 int; n2 int; nb int; na int; r record; b_ars numeric; a_ars numeric; a_usd numeric; b_eur numeric; a_eur numeric; b_usd numeric;
BEGIN
  -- Casos sintéticos (sin datos)
  e := public.delivery_payment_cc_equivalence('ARS',180000,ARRAY['USD'],120,ARRAY['ARS'],180000,1500);
  IF (e->>'monto')::numeric <> 120 OR e->>'moneda' <> 'USD' OR (e#>>'{extra,monto_original}')::numeric <> 180000 OR e#>>'{extra,moneda_original}' <> 'ARS' OR (e#>>'{extra,tipo_cambio}')::numeric <> 1500 THEN RAISE EXCEPTION 'T1 equivalencia exacta: %', e; END IF;
  e := public.delivery_payment_cc_equivalence('ARS',90000,ARRAY['USD'],120,ARRAY['ARS'],180000,1500);
  IF (e->>'monto')::numeric <> 60 THEN RAISE EXCEPTION 'T2 dos pagos que suman: %', e; END IF;
  e := public.delivery_payment_cc_equivalence('USD',120,ARRAY['ARS'],180000,ARRAY['USD'],120,1500);
  IF (e->>'monto')::numeric <> 180000 OR e->>'moneda' <> 'ARS' THEN RAISE EXCEPTION 'T3 inverso: %', e; END IF;
  IF public.delivery_payment_cc_equivalence('USD',120,ARRAY['USD'],120,ARRAY['USD'],120,1500) <> '{}' THEN RAISE EXCEPTION 'T4 misma moneda'; END IF;
  IF public.delivery_payment_cc_equivalence('ARS',180000,NULL,NULL,ARRAY['ARS'],180000,1500) <> '{}' THEN RAISE EXCEPTION 'T5 sin cargos'; END IF;
  e := public.delivery_payment_cc_equivalence('ARS',180000,ARRAY['USD'],120,ARRAY['ARS'],180000,NULL);
  IF e ? 'monto' OR e#>>'{extra,revision_moneda_motivo}' <> 'sin_tipo_de_cambio' THEN RAISE EXCEPTION 'T6 sin TC: %', e; END IF;
  e := public.delivery_payment_cc_equivalence('EUR',100,ARRAY['ARS','USD'],500,ARRAY['EUR'],100,1500);
  IF e ? 'monto' OR e#>>'{extra,revision_moneda_motivo}' <> 'cargos_en_monedas_mixtas' THEN RAISE EXCEPTION 'T7 cargos mixtos: %', e; END IF;
  e := public.delivery_payment_cc_equivalence('ARS',100000,ARRAY['USD'],120,ARRAY['ARS'],100000,1500);
  IF e ? 'monto' OR e#>>'{extra,revision_moneda_motivo}' <> 'monto_no_equivalente' THEN RAISE EXCEPTION 'T8 parcial: %', e; END IF;
  e := public.delivery_payment_cc_equivalence('ARS',90000,ARRAY['USD'],120,ARRAY['ARS','EUR'],90060,1500);
  IF e ? 'monto' OR e#>>'{extra,revision_moneda_motivo}' <> 'pagos_en_monedas_mixtas' THEN RAISE EXCEPTION 'T9 pagos mixtos: %', e; END IF;
  e := public.delivery_payment_cc_equivalence('EUR',100,ARRAY['USD'],120,ARRAY['EUR'],100,1500);
  IF e ? 'monto' OR e#>>'{extra,revision_moneda_motivo}' <> 'par_de_monedas_sin_tipo_de_cambio' THEN RAISE EXCEPTION 'T10 par sin TC: %', e; END IF;

  -- Antes / después con los datos reales (solo lectura)
  SELECT count(*) INTO nb FROM _cc_before;
  SELECT count(*) INTO na FROM public.vw_cuenta_corriente_movimientos;
  SELECT count(*) INTO n1 FROM (SELECT * FROM _cc_before EXCEPT SELECT * FROM public.vw_cuenta_corriente_movimientos) x WHERE fuente_id <> pay;
  SELECT count(*) INTO n2 FROM (SELECT * FROM public.vw_cuenta_corriente_movimientos EXCEPT SELECT * FROM _cc_before) x WHERE fuente_id <> pay;
  IF nb = 0 OR nb <> na OR n1 <> 0 OR n2 <> 0 THEN RAISE EXCEPTION 'Otras filas cambiaron: antes % despues % dif % / %', nb, na, n1, n2; END IF;
  SELECT * INTO r FROM public.vw_cuenta_corriente_movimientos WHERE fuente_id = pay;
  IF NOT FOUND OR r.moneda <> 'USD' OR r.haber <> 120 OR (r.referencia_extra->>'monto_original')::numeric <> 180000 OR r.referencia_extra->>'moneda_original' <> 'ARS' OR (r.referencia_extra->>'tipo_cambio')::numeric <> 1500 THEN RAISE EXCEPTION 'Fila de Pablo inesperada: %', to_jsonb(r); END IF;
  SELECT coalesce(sum(debe-haber) FILTER (WHERE moneda='ARS'),0), coalesce(sum(debe-haber) FILTER (WHERE moneda='USD'),0), coalesce(sum(debe-haber) FILTER (WHERE moneda='EUR'),0) INTO b_ars, b_usd, b_eur FROM _cc_before WHERE alumno_id = pablo;
  SELECT coalesce(sum(debe-haber) FILTER (WHERE moneda='ARS'),0), coalesce(sum(debe-haber) FILTER (WHERE moneda='USD'),0), coalesce(sum(debe-haber) FILTER (WHERE moneda='EUR'),0) INTO a_ars, a_usd, a_eur FROM public.vw_cuenta_corriente_movimientos WHERE alumno_id = pablo;
  IF a_usd <> 0 OR a_ars <> 117645.43 OR a_ars <> b_ars + 180000 OR a_eur <> b_eur OR abs(a_eur) <> 48 THEN
    RAISE EXCEPTION 'Saldos de Pablo: antes ARS % USD % EUR % / despues ARS % USD % EUR %', b_ars, b_usd, b_eur, a_ars, a_usd, a_eur;
  END IF;
  IF (SELECT monto FROM public.delivery_list_payments WHERE id = pay) <> 180000 OR (SELECT moneda FROM public.delivery_list_payments WHERE id = pay) <> 'ARS' THEN RAISE EXCEPTION 'El pago original cambió'; END IF;
END $t$;
