-- Detalle público de cuenta: precio de la suscripción igual a la cuenta corriente
-- (COALESCE(precio_final, precio_base, planes.precio, 0), también con método pendiente)
-- y cargos manuales pendientes como renglón informativo (sin checkout).
-- Solo definiciones; no cambia datos.

CREATE OR REPLACE FUNCTION public._cuenta_publica_cargos_pendientes(p_alumno_id uuid)
 RETURNS TABLE(id uuid, concepto text, fecha date, moneda text, total numeric, pagado numeric, por_pagar numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Cargos manuales (sin vínculo a otra fuente) y solo los pagos vinculados a ese
  -- cargo que la cuenta corriente reconoce: crédito aplicado al cargo o imputación.
  -- El crédito libre no se descuenta acá: se reparte una sola vez en el detalle.
  WITH pagos AS (
    SELECT x.cargo_id, x.moneda, SUM(x.haber)::numeric AS pagado
    FROM (
      SELECT m.fuente_id AS cargo_id, COALESCE(m.moneda,'ARS') AS moneda, m.haber
      FROM public.vw_cuenta_corriente_movimientos m
      WHERE m.alumno_id = p_alumno_id AND m.haber > 0
        AND m.tipo = 'ajuste_credito' AND m.fuente_tabla = 'cuenta_ajustes'
        AND m.referencia_extra->>'aplicado_a_fuente_tabla' = 'cuenta_ajustes'
      UNION ALL
      SELECT (m.referencia_extra->>'obligacion_id')::uuid, COALESCE(m.moneda,'ARS'), m.haber
      FROM public.vw_cuenta_corriente_movimientos m
      WHERE m.alumno_id = p_alumno_id AND m.haber > 0
        AND m.tipo = 'pago_imputacion'
        AND m.referencia_extra->>'obligacion_tipo' = 'otro'
        -- Un crédito todavía libre ya se reparte en el detalle: no contarlo dos veces.
        AND NOT (m.referencia_extra->>'pago_origen_tipo' = 'cuenta_ajuste' AND EXISTS (
          SELECT 1 FROM public.cuenta_ajustes cl
          WHERE cl.id = (m.referencia_extra->>'pago_origen_id')::uuid
            AND cl.tipo = 'credito' AND cl.aplicado_a_fuente_id IS NULL))
    ) x
    GROUP BY x.cargo_id, x.moneda
  )
  SELECT ca.id,
    COALESCE(NULLIF(btrim(ca.concepto),''), 'Cargo')::text,
    ca.fecha,
    COALESCE(ca.moneda,'ARS')::text,
    ca.monto::numeric,
    COALESCE(pg.pagado,0)::numeric,
    (ca.monto - COALESCE(pg.pagado,0))::numeric
  FROM public.cuenta_ajustes ca
  LEFT JOIN pagos pg ON pg.cargo_id = ca.id AND pg.moneda = COALESCE(ca.moneda,'ARS')
  WHERE ca.alumno_id = p_alumno_id AND ca.tipo = 'cargo'
    AND ca.aplicado_a_fuente_id IS NULL AND ca.aplicado_a_fuente_tabla IS NULL
    AND (ca.monto - COALESCE(pg.pagado,0)) > 0.01;
$function$;

REVOKE ALL ON FUNCTION public._cuenta_publica_cargos_pendientes(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._cuenta_publica_cargos_pendientes(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_cuenta_publica_deudas_raw(p_alumno_id uuid)
 RETURNS TABLE(moneda text, por_pagar numeric)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH pagos AS (
    SELECT
      CASE WHEN fuente_tabla = 'mp_account_movements' AND referencia_extra ? 'suscripcion_id'
           THEN 'suscripciones' ELSE fuente_tabla END AS fuente_tabla,
      CASE WHEN fuente_tabla = 'mp_account_movements' AND referencia_extra ? 'suscripcion_id'
           THEN (referencia_extra->>'suscripcion_id')::uuid ELSE fuente_id END AS fuente_id,
      SUM(haber)::numeric AS pagado
    FROM public.vw_cuenta_corriente_movimientos
    WHERE alumno_id = p_alumno_id AND haber > 0
    GROUP BY 1, 2
  )
  SELECT COALESCE(p.moneda,'ARS')::text,
    (COALESCE(s.precio_final, s.precio_base, p.precio, 0) - COALESCE(pg.pagado, 0))::numeric
  FROM public.suscripciones s
  JOIN public.planes p ON p.id = s.plan_id
  LEFT JOIN pagos pg ON pg.fuente_tabla='suscripciones' AND pg.fuente_id = s.id
  WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL
    AND s.estado <> 'cancelada'
    AND (COALESCE(s.precio_final, s.precio_base, p.precio, 0) - COALESCE(pg.pagado, 0)) > 0.01
  UNION ALL
  SELECT ri.currency::text, ri.balance_due::numeric
  FROM public.reservation_installments ri
  JOIN public.event_reservations er ON er.id = ri.reservation_id
  WHERE er.alumno_id = p_alumno_id AND ri.condoned_at IS NULL
    AND ri.status IN ('pendiente','parcial','vencida') AND ri.balance_due > 0.01
    AND er.cancelled_at IS NULL AND COALESCE(er.reservation_status,'pendiente') <> 'cancelada'
  UNION ALL
  SELECT COALESCE(so.currency,'ARS')::text, (so.total - COALESCE(pg.pagado,0))::numeric
  FROM public.store_orders so
  LEFT JOIN (
    SELECT fuente_id, SUM(haber)::numeric AS pagado
    FROM public.vw_cuenta_corriente_movimientos
    WHERE alumno_id = p_alumno_id AND haber > 0 AND fuente_tabla='store_orders'
    GROUP BY fuente_id
  ) pg ON pg.fuente_id = so.id
  WHERE so.alumno_id = p_alumno_id
    AND COALESCE(so.status,'') NOT IN ('cancelado','cancelada')
    AND (so.total - COALESCE(pg.pagado, 0)) > 0.01
  UNION ALL
  SELECT COALESCE(sp.moneda,'ARS')::text, sp.saldo_pendiente::numeric
  FROM public.store_preorders sp
  WHERE sp.alumno_id = p_alumno_id AND sp.cancelada_at IS NULL
    AND sp.estado NOT IN ('cancelada','entregada') AND sp.saldo_pendiente > 0.01
  UNION ALL
  SELECT c.moneda::text, c.por_pagar::numeric
  FROM public._cuenta_publica_cargos_pendientes(p_alumno_id) c;
$function$;

CREATE OR REPLACE FUNCTION public.get_cuenta_publica_legacy(p_token uuid, p_user_agent text DEFAULT NULL::text, p_ip text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_token_row public.cuenta_corriente_tokens%ROWTYPE;
  v_alumno record; v_saludo text;
  v_deudas jsonb; v_creditos jsonb; v_pagos jsonb;
BEGIN
  SELECT * INTO v_token_row FROM public.cuenta_corriente_tokens WHERE token = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('valid', false, 'reason','not_found'); END IF;
  IF v_token_row.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('valid', false, 'reason','revoked'); END IF;
  IF v_token_row.expires_at IS NOT NULL AND v_token_row.expires_at < now() THEN
    RETURN jsonb_build_object('valid', false, 'reason','expired');
  END IF;

  UPDATE public.cuenta_corriente_tokens
  SET last_accessed_at = now(), access_count = access_count + 1,
      last_user_agent = COALESCE(p_user_agent, last_user_agent),
      last_ip = COALESCE(p_ip, last_ip)
  WHERE id = v_token_row.id;

  SELECT nombre, apellido INTO v_alumno FROM public.alumnos WHERE id = v_token_row.alumno_id;
  v_saludo := COALESCE(v_alumno.nombre,'') ||
              CASE WHEN v_alumno.apellido IS NOT NULL AND length(v_alumno.apellido) > 0
                   THEN ' ' || upper(left(v_alumno.apellido,1)) || '.' ELSE '' END;

  WITH pagos AS (
    SELECT
      CASE WHEN fuente_tabla = 'mp_account_movements' AND referencia_extra ? 'suscripcion_id'
           THEN 'suscripciones' ELSE fuente_tabla END AS fuente_tabla,
      CASE WHEN fuente_tabla = 'mp_account_movements' AND referencia_extra ? 'suscripcion_id'
           THEN (referencia_extra->>'suscripcion_id')::uuid ELSE fuente_id END AS fuente_id,
      SUM(haber)::numeric AS pagado
    FROM public.vw_cuenta_corriente_movimientos
    WHERE alumno_id = v_token_row.alumno_id AND haber > 0
    GROUP BY 1, 2
  ),
  subs AS (
    SELECT 'suscripcion'::text AS tipo, s.id::text AS ref_id,
      COALESCE(p.nombre,'Plan') ||
        CASE WHEN s.fecha_inicio IS NOT NULL THEN ' — ' || to_char(s.fecha_inicio,'TMMonth YYYY') ELSE '' END AS concepto,
      s.fecha_fin AS due_date,
      COALESCE(s.precio_final, s.precio_base, p.precio, 0)::numeric AS total,
      COALESCE(pg.pagado,0)::numeric AS pagado,
      (COALESCE(s.precio_final, s.precio_base, p.precio, 0) - COALESCE(pg.pagado,0))::numeric AS por_pagar,
      COALESCE(p.moneda,'ARS') AS moneda, s.estado AS estado, true AS mp_disponible,
      jsonb_build_object('plan_id', s.plan_id, 'alumno_id', s.alumno_id, 'suscripcion_id', s.id) AS payment_payload
    FROM public.suscripciones s
    JOIN public.planes p ON p.id = s.plan_id
    LEFT JOIN pagos pg ON pg.fuente_tabla='suscripciones' AND pg.fuente_id = s.id
    WHERE s.alumno_id = v_token_row.alumno_id AND s.cancelada_at IS NULL
      AND s.estado NOT IN ('cancelada','finalizada')
      AND (COALESCE(s.precio_final, s.precio_base, p.precio, 0) - COALESCE(pg.pagado,0)) > 0.01
  ),
  cuotas AS (
    SELECT 'evento_cuota'::text AS tipo, ri.id::text AS ref_id,
      COALESCE(e.title,'Evento') || ' — ' || ri.label AS concepto,
      ri.due_date AS due_date, ri.amount::numeric AS total,
      ri.paid_amount::numeric AS pagado, ri.balance_due::numeric AS por_pagar,
      ri.currency AS moneda, ri.status AS estado, true AS mp_disponible,
      jsonb_build_object('reservation_id', ri.reservation_id,'installment_number', ri.installment_number,'amount', ri.balance_due,'installment_id', ri.id) AS payment_payload
    FROM public.reservation_installments ri
    JOIN public.event_reservations er ON er.id = ri.reservation_id
    JOIN public.events e ON e.id = er.event_id
    WHERE er.alumno_id = v_token_row.alumno_id AND ri.condoned_at IS NULL
      AND ri.status IN ('pendiente','parcial','vencida') AND ri.balance_due > 0.01
      AND er.cancelled_at IS NULL AND COALESCE(er.reservation_status,'pendiente') <> 'cancelada'
  ),
  reservas_sin_cuotas AS (
    SELECT 'evento_cuota'::text AS tipo, er.id::text AS ref_id,
      COALESCE(e.title,'Evento') ||
        CASE WHEN er.package_nombre_snapshot IS NOT NULL THEN ' — ' || er.package_nombre_snapshot ELSE '' END AS concepto,
      COALESCE(er.next_due_date, er.created_at::date) AS due_date,
      COALESCE(er.amount_total, er.price_snapshot, er.monto, 0)::numeric AS total,
      COALESCE(pg.pagado, er.amount_paid, 0)::numeric AS pagado,
      (COALESCE(er.amount_total, er.price_snapshot, er.monto, 0) - COALESCE(pg.pagado, er.amount_paid, 0))::numeric AS por_pagar,
      COALESCE(er.currency_snapshot, er.moneda, e.currency,'ARS') AS moneda,
      er.reservation_status AS estado, true AS mp_disponible,
      jsonb_build_object('reservation_id', er.id, 'amount', (COALESCE(er.amount_total, er.price_snapshot, er.monto, 0) - COALESCE(pg.pagado, er.amount_paid, 0))) AS payment_payload
    FROM public.event_reservations er
    JOIN public.events e ON e.id = er.event_id
    LEFT JOIN pagos pg ON pg.fuente_tabla='reservation_payments' AND pg.fuente_id = er.id
    WHERE er.alumno_id = v_token_row.alumno_id AND er.cancelled_at IS NULL
      AND COALESCE(er.reservation_status,'pendiente') <> 'cancelada'
      AND NOT EXISTS (
        SELECT 1 FROM public.reservation_installments ri
        WHERE ri.reservation_id = er.id AND ri.condoned_at IS NULL AND ri.balance_due > 0.01
      )
      AND (COALESCE(er.amount_total, er.price_snapshot, er.monto, 0) - COALESCE(pg.pagado, er.amount_paid, 0)) > 0.01
  ),
  ordenes AS (
    SELECT 'tienda'::text AS tipo, so.id::text AS ref_id,
      'Pedido tienda #' || so.order_number AS concepto,
      so.created_at::date AS due_date, so.total::numeric AS total,
      COALESCE(pg.pagado,0)::numeric AS pagado,
      (so.total - COALESCE(pg.pagado,0))::numeric AS por_pagar,
      so.currency AS moneda, so.status AS estado, true AS mp_disponible,
      jsonb_build_object('order_id', so.id) AS payment_payload
    FROM public.store_orders so
    LEFT JOIN pagos pg ON pg.fuente_tabla='store_orders' AND pg.fuente_id = so.id
    WHERE so.alumno_id = v_token_row.alumno_id
      AND so.status IN ('pendiente_pago','pendiente_verificacion')
      AND (so.total - COALESCE(pg.pagado,0)) > 0.01
  ),
  preventas AS (
    SELECT 'preventa'::text AS tipo, sp.id::text AS ref_id,
      'Preventa: ' || sp.producto_nombre AS concepto,
      sp.created_at::date AS due_date, sp.precio_total::numeric AS total,
      (sp.precio_total - sp.saldo_pendiente)::numeric AS pagado,
      sp.saldo_pendiente::numeric AS por_pagar,
      sp.moneda AS moneda, sp.estado AS estado, true AS mp_disponible,
      jsonb_build_object('preorder_id', sp.id) AS payment_payload
    FROM public.store_preorders sp
    WHERE sp.alumno_id = v_token_row.alumno_id AND sp.cancelada_at IS NULL
      AND sp.estado NOT IN ('cancelada','entregada') AND sp.saldo_pendiente > 0.01
  ),
  cargos AS (
    -- Cargo manual pendiente: informativo, sin checkout. Nunca expone notas.
    SELECT 'ajuste_cargo'::text AS tipo, c.id::text AS ref_id,
      c.concepto AS concepto,
      c.fecha AS due_date, c.total, c.pagado, c.por_pagar,
      c.moneda, 'pendiente'::text AS estado, false AS mp_disponible,
      '{}'::jsonb AS payment_payload
    FROM public._cuenta_publica_cargos_pendientes(v_token_row.alumno_id) c
  ),
  todas AS (
    SELECT * FROM subs UNION ALL SELECT * FROM cuotas UNION ALL SELECT * FROM reservas_sin_cuotas
    UNION ALL SELECT * FROM ordenes UNION ALL SELECT * FROM preventas
    UNION ALL SELECT * FROM cargos
  ),
  credit_pool AS (
    SELECT moneda, SUM(monto)::numeric AS pool
    FROM public.cuenta_ajustes
    WHERE alumno_id = v_token_row.alumno_id AND tipo='credito' AND aplicado_a_fuente_id IS NULL
    GROUP BY moneda
  ),
  distrib AS (
    SELECT t.*,
      LEAST(t.por_pagar,
            GREATEST(0,
              COALESCE((SELECT pool FROM credit_pool cp WHERE cp.moneda = t.moneda),0)
              - COALESCE(SUM(t.por_pagar) OVER (
                  PARTITION BY t.moneda
                  ORDER BY t.due_date NULLS LAST, t.ref_id
                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                ),0)
            )
      ) AS credito_aplicado
    FROM todas t
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'tipo', d.tipo, 'ref_id', d.ref_id, 'concepto', d.concepto,
      'due_date', CASE WHEN d.tipo = 'ajuste_cargo' THEN NULL ELSE d.due_date END,
      'fecha', CASE WHEN d.tipo = 'ajuste_cargo' THEN d.due_date ELSE NULL END,
      'total', d.total, 'pagado', d.pagado,
      'por_pagar', d.por_pagar,
      'credito_aplicado', d.credito_aplicado,
      'por_pagar_neto', (d.por_pagar - d.credito_aplicado),
      'moneda', d.moneda, 'estado', d.estado, 'mp_disponible', d.mp_disponible,
      'payment_payload', d.payment_payload
    )
    ORDER BY d.due_date NULLS LAST, d.ref_id
  ), '[]'::jsonb) INTO v_deudas FROM distrib d;

  WITH pool_por_moneda AS (
    SELECT moneda, SUM(monto)::numeric AS pool
    FROM public.cuenta_ajustes
    WHERE alumno_id = v_token_row.alumno_id AND tipo='credito' AND aplicado_a_fuente_id IS NULL
    GROUP BY moneda
  ),
  usado AS (
    SELECT moneda, SUM(por_pagar)::numeric AS deuda
    FROM public.get_cuenta_publica_deudas_raw(v_token_row.alumno_id)
    GROUP BY moneda
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('moneda', p.moneda, 'monto', GREATEST(p.pool - COALESCE(u.deuda,0), 0))), '[]'::jsonb)
  INTO v_creditos
  FROM pool_por_moneda p LEFT JOIN usado u ON u.moneda = p.moneda
  WHERE (p.pool - COALESCE(u.deuda,0)) > 0.01;

  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb)
  INTO v_pagos
  FROM (
    SELECT jsonb_build_object(
      'fecha', m.fecha, 'concepto', m.concepto, 'monto', m.haber,
      'moneda', m.moneda, 'tipo', m.tipo
    ) AS x
    FROM public.vw_cuenta_corriente_movimientos m
    WHERE m.alumno_id = v_token_row.alumno_id AND m.haber > 0
      AND m.tipo NOT IN ('ajuste_credito')  -- excluye la fila virtual de aplicación de crédito
    ORDER BY m.fecha DESC NULLS LAST
    LIMIT 10
  ) sub;

  RETURN jsonb_build_object(
    'valid', true, 'saludo', v_saludo,
    'deudas', COALESCE(v_deudas,'[]'::jsonb),
    'creditos', COALESCE(v_creditos,'[]'::jsonb),
    'pagos', COALESCE(v_pagos,'[]'::jsonb)
  );
END; $function$;

CREATE OR REPLACE FUNCTION public.cuenta_publica_consume_credit(p_token uuid, p_fuente_tabla text, p_fuente_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_token public.cuenta_corriente_tokens%ROWTYPE;
  v_moneda text; v_por_pagar numeric := 0; v_credit_pool numeric := 0;
  v_to_apply numeric := 0; v_remaining numeric := 0;
  v_row record; v_sub public.suscripciones%ROWTYPE;
  v_left numeric;
BEGIN
  SELECT * INTO v_token FROM public.cuenta_corriente_tokens WHERE token = p_token;
  IF NOT FOUND OR v_token.revoked_at IS NOT NULL
     OR (v_token.expires_at IS NOT NULL AND v_token.expires_at < now()) THEN
    RETURN jsonb_build_object('ok', false, 'reason','invalid_token');
  END IF;

  IF p_fuente_tabla <> 'suscripciones' THEN
    -- MVP: sólo suscripciones aplican crédito automático desde el link público
    RETURN jsonb_build_object('ok', true, 'applied', 0, 'remaining', 0, 'moneda','ARS', 'fully_paid', false);
  END IF;

  SELECT * INTO v_sub FROM public.suscripciones WHERE id = p_fuente_id AND alumno_id = v_token.alumno_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason','not_found'); END IF;

  SELECT COALESCE(p.moneda,'ARS') INTO v_moneda FROM public.planes p WHERE p.id = v_sub.plan_id;

  v_por_pagar := COALESCE(v_sub.precio_final, v_sub.precio_base,
                          (SELECT precio FROM public.planes WHERE id = v_sub.plan_id), 0)
  - COALESCE((
    SELECT SUM(haber) FROM public.vw_cuenta_corriente_movimientos
    WHERE alumno_id = v_token.alumno_id AND (
            (fuente_tabla='suscripciones' AND fuente_id = p_fuente_id)
         OR (fuente_tabla='mp_account_movements' AND (referencia_extra->>'suscripcion_id')::uuid = p_fuente_id))
  ),0);

  IF v_por_pagar <= 0.01 THEN
    RETURN jsonb_build_object('ok', true, 'applied', 0, 'remaining', 0, 'moneda', v_moneda, 'fully_paid', true);
  END IF;

  SELECT COALESCE(SUM(monto),0) INTO v_credit_pool
  FROM public.cuenta_ajustes
  WHERE alumno_id = v_token.alumno_id AND tipo='credito'
    AND aplicado_a_fuente_id IS NULL AND moneda = v_moneda;

  v_to_apply := LEAST(v_por_pagar, v_credit_pool);
  IF v_to_apply <= 0.01 THEN
    RETURN jsonb_build_object('ok', true, 'applied', 0, 'remaining', v_por_pagar, 'moneda', v_moneda, 'fully_paid', false);
  END IF;

  v_left := v_to_apply;
  FOR v_row IN
    SELECT * FROM public.cuenta_ajustes
    WHERE alumno_id = v_token.alumno_id AND tipo='credito'
      AND aplicado_a_fuente_id IS NULL AND moneda = v_moneda
    ORDER BY fecha ASC, created_at ASC
  LOOP
    EXIT WHEN v_left <= 0.01;
    IF v_row.monto <= v_left + 0.01 THEN
      UPDATE public.cuenta_ajustes
      SET aplicado_a_fuente_tabla = p_fuente_tabla,
          aplicado_a_fuente_id = p_fuente_id,
          updated_at = now()
      WHERE id = v_row.id;
      v_left := v_left - v_row.monto;
    ELSE
      UPDATE public.cuenta_ajustes
      SET monto = v_row.monto - v_left, updated_at = now()
      WHERE id = v_row.id;
      INSERT INTO public.cuenta_ajustes (
        alumno_id, tipo, concepto, monto, moneda, fecha,
        notas, medio_pago, aplicado_a_fuente_tabla, aplicado_a_fuente_id
      ) VALUES (
        v_row.alumno_id, 'credito', COALESCE(v_row.concepto,'Aplicación de saldo a favor'),
        v_left, v_row.moneda, CURRENT_DATE,
        'Split automático — aplicado a deuda', v_row.medio_pago,
        p_fuente_tabla, p_fuente_id
      );
      v_left := 0;
    END IF;
  END LOOP;

  v_remaining := v_por_pagar - v_to_apply;

  -- Si cubre la deuda completa, marcar sub como pagada por saldo a favor
  IF v_remaining <= 0.01 THEN
    ALTER TABLE public.suscripciones DISABLE TRIGGER trg_guard_suscripcion_student_update;
    UPDATE public.suscripciones
    SET metodo_pago = 'saldo_a_favor',
        origen_registro = COALESCE(origen_registro,'cargado_admin'),
        estado = CASE
                   WHEN fecha_fin IS NOT NULL AND fecha_fin < CURRENT_DATE THEN 'finalizada'
                   ELSE 'activa'
                 END,
        fecha_inicio = COALESCE(fecha_inicio, CURRENT_DATE),
        updated_at = now()
    WHERE id = p_fuente_id;
    ALTER TABLE public.suscripciones ENABLE TRIGGER trg_guard_suscripcion_student_update;
  END IF;

  RETURN jsonb_build_object(
    'ok', true, 'applied', v_to_apply, 'remaining', v_remaining,
    'moneda', v_moneda, 'fully_paid', (v_remaining <= 0.01)
  );
END; $function$;
