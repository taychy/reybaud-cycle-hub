-- Facturación: control contable de viajes internacionales en moneda extranjera + conciliación de la cola.
-- No destructivo e idempotente: no toca pagos, cuotas, reservas, saldos ni comprobantes.

ALTER TABLE public.facturacion_cola ADD COLUMN IF NOT EXISTS circuito text NOT NULL DEFAULT 'operativa';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'facturacion_cola_circuito_check') THEN
    ALTER TABLE public.facturacion_cola ADD CONSTRAINT facturacion_cola_circuito_check CHECK (circuito IN ('operativa','control_moneda_extranjera'));
  END IF;
END $$;
COMMENT ON COLUMN public.facturacion_cola.circuito IS 'Derivado: operativa (cola de facturación en pesos) o control_moneda_extranjera (viaje internacional cobrado en EUR/USD; control contable y revisión fiscal manual, sin exención).';
CREATE INDEX IF NOT EXISTS facturacion_cola_circuito_pendiente_idx ON public.facturacion_cola (circuito, pagado_at DESC) WHERE estado = 'pendiente';

-- Viaje internacional (camp/viaje con moneda del evento no ARS o política de pagos internacionales) cobrado en moneda extranjera.
CREATE OR REPLACE FUNCTION public._fact_cola_circuito(p_source text, p_referencia_tipo text, p_referencia_id uuid, p_moneda text)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN p_source = 'reservation_payment' AND p_referencia_tipo = 'reservation_payment'
      AND upper(coalesce(p_moneda, 'ARS')) <> 'ARS'
      AND EXISTS (
        SELECT 1 FROM public.reservation_payments rp
        JOIN public.event_reservations er ON er.id = rp.reservation_id
        JOIN public.events e ON e.id = er.event_id
        WHERE rp.id = p_referencia_id AND e.type::text IN ('camp','viaje')
          AND (upper(coalesce(e.currency, 'ARS')) <> 'ARS' OR coalesce(e.metadata, '{}'::jsonb) ? 'payment_policy'))
    THEN 'control_moneda_extranjera' ELSE 'operativa' END
$function$;
REVOKE ALL ON FUNCTION public._fact_cola_circuito(text, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._fact_cola_circuito(text, text, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public._fact_cola_evaluar(r facturacion_cola)
 RETURNS facturacion_cola
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tz text := 'America/Argentina/Buenos_Aires';
  v_today date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  v_seg text := public._fact_segmento_norm(r.segmento);
  v_res jsonb; v_doc jsonb; v_emisor_expl uuid;
  v_desde date; v_hasta date; v_mes date;
  v_doc_raw text; v_tipo_doc text;
  v_cfg public.emisor_segmento_config%ROWTYPE; v_em public.emisores_fiscales%ROWTYPE;
  v_rango int; v_cuenta_ref uuid;
  v_pay_status text; v_pay_anulado timestamptz;
BEGIN
  IF r.auto_estado IN ('emitiendo','facturada') THEN RETURN r; END IF;
  IF r.estado IN ('facturada','excluida','anulada') THEN r.auto_estado := r.estado; RETURN r; END IF;

  v_mes := date_trunc('month', (r.pagado_at AT TIME ZONE v_tz))::date;

  IF r.referencia_tipo = 'suscripcion' THEN
    SELECT s.cuenta_mp_id, s.fecha_inicio, s.fecha_fin INTO v_cuenta_ref, v_desde, v_hasta
    FROM public.suscripciones s WHERE s.id = r.referencia_id;
  ELSIF r.referencia_tipo IN ('reservation_payment','evento') THEN
    SELECT rp.cuenta_mp_id, e.date, coalesce(e.end_date, e.date), rp.status, rp.anulado_at INTO v_cuenta_ref, v_desde, v_hasta, v_pay_status, v_pay_anulado
    FROM public.reservation_payments rp
    LEFT JOIN public.event_reservations er ON er.id = rp.reservation_id
    LEFT JOIN public.events e ON e.id = er.event_id
    WHERE rp.id = r.referencia_id;
  ELSIF r.referencia_tipo = 'pedido_tienda' THEN
    SELECT o.cuenta_mp_id, o.tienda_emisor_id INTO v_cuenta_ref, v_emisor_expl
    FROM public.store_orders o WHERE o.id = r.referencia_id;
  ELSIF r.referencia_tipo = 'pedido' THEN
    SELECT p.cuenta_mp_id INTO v_cuenta_ref FROM public.store_preorders p WHERE p.id = r.referencia_id;
  END IF;
  IF r.cuenta_mp_id IS NULL THEN r.cuenta_mp_id := v_cuenta_ref; END IF;

  r.servicio_desde := coalesce(v_desde, v_mes);
  r.servicio_hasta := coalesce(v_hasta, (v_mes + interval '1 month - 1 day')::date);
  r.fecha_comprobante := (r.pagado_at AT TIME ZONE v_tz)::date;

  -- El cobro de origen dejó de estar validado: nunca se emite solo.
  IF r.referencia_tipo = 'reservation_payment' AND v_pay_status IS NOT NULL
     AND (v_pay_status <> 'validado' OR v_pay_anulado IS NOT NULL) THEN
    r.auto_estado := 'error_manual';
    r.auto_motivo := 'pago_fuente_no_vigente: el pago de origen ya no está validado; revisar antes de facturar';
    RETURN r;
  END IF;

  IF upper(coalesce(r.moneda,'ARS')) <> 'ARS' THEN
    IF r.circuito = 'control_moneda_extranjera' THEN
      -- Viaje internacional cobrado en moneda extranjera: control contable aparte, no es un error operativo.
      r.auto_estado := 'moneda_no_soportada_automaticamente';
      r.auto_motivo := format('control_moneda_extranjera: viaje internacional cobrado en %s; fuera de la facturación automática en pesos, sujeto a revisión fiscal manual', upper(r.moneda));
    ELSE
      r.auto_estado := 'error_manual';
      r.auto_motivo := 'moneda_no_soportada_automaticamente: solo ARS en esta fase';
    END IF;
    RETURN r;
  END IF;

  v_doc_raw := nullif(regexp_replace(coalesce(r.cliente_cuit,''), '[^0-9]', '', 'g'), '');
  IF v_doc_raw IS NULL THEN
    r.auto_estado := 'requiere_datos_fiscales';
    r.auto_motivo := 'Falta DNI/CUIT del cliente';
    RETURN r;
  END IF;
  IF length(v_doc_raw) = 11 THEN v_tipo_doc := 'cuit';
  ELSIF length(v_doc_raw) BETWEEN 7 AND 8 THEN v_tipo_doc := 'dni';
  ELSE
    r.auto_estado := 'requiere_datos_fiscales';
    r.auto_motivo := format('Documento inválido (%s dígitos): se espera DNI de 7-8 u CUIT de 11', length(v_doc_raw));
    RETURN r;
  END IF;
  r.cliente_cuit := v_doc_raw;

  v_res := public.resolver_emisor_facturacion(v_seg, r.metodo_pago, r.cuenta_mp_id, v_emisor_expl, r.emisor_override_id);
  r.emisor_resuelto_id := (v_res->>'emisor_id')::uuid;
  r.cuenta_mp_id := coalesce((v_res->>'cuenta_mp_id')::uuid, r.cuenta_mp_id);
  IF r.emisor_resuelto_id IS NULL THEN
    r.auto_estado := 'requiere_revision_emisor';
    r.auto_motivo := coalesce(v_res->>'motivo', 'No se pudo resolver el emisor');
    RETURN r;
  END IF;

  SELECT * INTO v_em FROM public.emisores_fiscales WHERE id = r.emisor_resuelto_id;
  SELECT * INTO v_cfg FROM public.emisor_segmento_config WHERE emisor_id = r.emisor_resuelto_id AND segmento = v_seg;

  IF NOT coalesce(v_cfg.habilitado, false) THEN
    r.auto_estado := 'requiere_revision_emisor';
    r.auto_motivo := 'El emisor resuelto no está habilitado para este tipo de cobro';
    RETURN r;
  END IF;

  IF NOT coalesce(v_em.facturacion_automatica, false) OR NOT coalesce(v_cfg.auto_habilitado, false) OR v_cfg.auto_desde IS NULL THEN
    r.auto_estado := 'manual';
    r.auto_motivo := 'Facturación automática apagada para este emisor y tipo de cobro';
    RETURN r;
  END IF;

  IF r.ingreso <> 'automatico' OR r.pagado_at < v_cfg.auto_desde OR r.created_at < v_cfg.auto_desde THEN
    r.auto_estado := 'manual';
    r.auto_motivo := 'Cobro anterior a la activación: se factura a mano';
    RETURN r;
  END IF;

  IF NOT coalesce(v_em.tiene_credenciales, false) THEN
    r.auto_estado := 'error_manual';
    r.auto_motivo := 'El emisor no tiene certificado ARCA cargado';
    RETURN r;
  END IF;

  v_rango := CASE WHEN v_seg = 'tienda' THEN 5 ELSE 10 END;
  IF r.fecha_comprobante < v_today - v_rango OR r.fecha_comprobante > v_today THEN
    r.auto_estado := 'error_manual';
    r.auto_motivo := format('fecha_fuera_de_rango_arca: el cobro es del %s y ARCA admite hasta %s días atrás', to_char(r.fecha_comprobante,'DD/MM/YYYY'), v_rango);
    RETURN r;
  END IF;

  r.auto_estado := 'pendiente';
  RETURN r;
END;
$function$;

CREATE OR REPLACE FUNCTION public.tg_facturacion_cola_auto()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Circuito siempre derivado del cobro de origen (no editable a mano).
  NEW.circuito := public._fact_cola_circuito(NEW.source, NEW.referencia_tipo, NEW.referencia_id, NEW.moneda);
  IF TG_OP = 'INSERT' THEN
    RETURN public._fact_cola_evaluar(NEW);
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado AND NEW.estado IN ('facturada','excluida','anulada') THEN
    NEW.auto_estado := NEW.estado; NEW.auto_lock_at := NULL;
    RETURN NEW;
  END IF;
  IF NEW.auto_reevaluar_at IS DISTINCT FROM OLD.auto_reevaluar_at
     OR NEW.emisor_override_id IS DISTINCT FROM OLD.emisor_override_id THEN
    RETURN public._fact_cola_evaluar(NEW);
  END IF;
  RETURN NEW;
END;
$function$;


-- Alinea las filas PENDIENTES derivadas de un pago de reserva con su pago de origen. Nunca toca filas
-- facturadas, excluidas, en emisión o con comprobante; deja nota y auditoría; repetirla no cambia nada.
CREATE OR REPLACE FUNCTION public._fact_cola_sync_reservation_payment(p_payment_id uuid, p_origen text DEFAULT 'pago_modificado', p_sync_concepto boolean DEFAULT false)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE p record; c record; v_n int := 0; v_concepto text; v_moneda text; v_metodo text; v_vigente boolean;
BEGIN
  SELECT rp.id, rp.amount, rp.currency, rp.status, rp.anulado_at, rp.payment_method, e.title INTO p
  FROM public.reservation_payments rp
  LEFT JOIN public.event_reservations er ON er.id = rp.reservation_id
  LEFT JOIN public.events e ON e.id = er.event_id
  WHERE rp.id = p_payment_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_vigente := p.status = 'validado' AND p.anulado_at IS NULL AND coalesce(p.amount, 0) > 0;
  v_moneda := coalesce(p.currency, 'ARS'); v_metodo := coalesce(p.payment_method, 'efectivo');

  FOR c IN SELECT * FROM public.facturacion_cola q
            WHERE q.referencia_tipo = 'reservation_payment' AND q.referencia_id = p_payment_id
            ORDER BY q.id FOR UPDATE
  LOOP
    CONTINUE WHEN c.estado <> 'pendiente' OR c.excluida_facturacion OR c.factura_id IS NOT NULL
      OR c.auto_estado IN ('emitiendo','facturada')
      OR EXISTS (SELECT 1 FROM public.facturas f
                  WHERE (f.facturacion_cola_id = c.id OR (f.facturacion_cola_id IS NULL AND f.referencia_tipo = c.referencia_tipo AND f.referencia_id = c.referencia_id))
                    AND (f.estado IN ('emitida','emitiendo') OR f.cae IS NOT NULL OR f.recuperacion_estado = 'incierta'));

    IF NOT v_vigente THEN
      IF c.auto_motivo IS NULL OR c.auto_motivo NOT LIKE 'pago_fuente_no_vigente%' THEN
        UPDATE public.facturacion_cola SET auto_reevaluar_at = clock_timestamp(), auto_intentos = 0, auto_proximo_intento_at = NULL WHERE id = c.id;
        INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
        VALUES (auth.uid(), 'system', 'facturacion.cola.pago_fuente_no_vigente', 'facturacion_cola', c.id::text,
          jsonb_build_object('payment_id', p_payment_id, 'origen', p_origen, 'estado_pago', p.status, 'anulado', p.anulado_at IS NOT NULL));
        v_n := v_n + 1;
      END IF;
      CONTINUE;
    END IF;

    v_concepto := CASE WHEN p_sync_concepto THEN concat('Evento ', coalesce(p.title, '')) ELSE c.concepto END;
    IF c.monto IS DISTINCT FROM p.amount::numeric OR upper(c.moneda) IS DISTINCT FROM upper(v_moneda)
       OR c.metodo_pago IS DISTINCT FROM v_metodo OR c.concepto IS DISTINCT FROM v_concepto
       OR c.circuito IS DISTINCT FROM public._fact_cola_circuito(c.source, c.referencia_tipo, c.referencia_id, v_moneda)
       OR c.auto_motivo LIKE 'pago_fuente_no_vigente%' THEN
      UPDATE public.facturacion_cola
         SET monto = p.amount, moneda = v_moneda, metodo_pago = v_metodo, concepto = v_concepto,
             notas = coalesce(notas || ' | ', '') || format('Conciliado con el pago de origen (%s): %s %s → %s %s', p_origen, c.monto, c.moneda, p.amount, v_moneda),
             auto_reevaluar_at = clock_timestamp(), auto_intentos = 0, auto_proximo_intento_at = NULL
       WHERE id = c.id;
      INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
      VALUES (auth.uid(), 'system', 'facturacion.cola.conciliacion_pago', 'facturacion_cola', c.id::text,
        jsonb_build_object('payment_id', p_payment_id, 'origen', p_origen,
          'antes', jsonb_build_object('monto', c.monto, 'moneda', c.moneda, 'metodo_pago', c.metodo_pago, 'concepto', c.concepto, 'circuito', c.circuito, 'auto_estado', c.auto_estado),
          'despues', jsonb_build_object('monto', p.amount, 'moneda', v_moneda, 'metodo_pago', v_metodo, 'concepto', v_concepto)));
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN v_n;
END;
$function$;
REVOKE ALL ON FUNCTION public._fact_cola_sync_reservation_payment(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._fact_cola_sync_reservation_payment(uuid, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.tg_reservation_payment_sync_facturacion()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  -- La conciliación de la cola nunca debe impedir una operación sobre el pago.
  BEGIN
    PERFORM public._fact_cola_sync_reservation_payment(NEW.id,
      CASE WHEN OLD.reservation_id IS DISTINCT FROM NEW.reservation_id THEN 'reimputacion' ELSE 'pago_modificado' END,
      OLD.reservation_id IS DISTINCT FROM NEW.reservation_id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'facturacion_cola conciliacion pago %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_reservation_payment_sync_facturacion() FROM PUBLIC, anon, authenticated;

-- El nombre ordena después de trg_reservation_payments_facturacion (alta y anulación), que conserva su lógica.
CREATE OR REPLACE TRIGGER trg_reservation_payments_facturacion_sync
AFTER UPDATE OF amount, currency, reservation_id, status, anulado_at, payment_method ON public.reservation_payments
FOR EACH ROW WHEN (OLD.amount IS DISTINCT FROM NEW.amount OR OLD.currency IS DISTINCT FROM NEW.currency
  OR OLD.reservation_id IS DISTINCT FROM NEW.reservation_id OR OLD.status IS DISTINCT FROM NEW.status
  OR OLD.anulado_at IS DISTINCT FROM NEW.anulado_at OR OLD.payment_method IS DISTINCT FROM NEW.payment_method)
EXECUTE FUNCTION public.tg_reservation_payment_sync_facturacion();

CREATE OR REPLACE FUNCTION public.enqueue_reservation_payment_facturacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_alumno_nombre text; v_alumno_doc text; v_evento_nombre text; v_pago_id text;
BEGIN
  IF NEW.payment_method = 'credito_interevento' THEN RETURN NEW; END IF;
  IF NEW.status = 'validado' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'validado') THEN
    BEGIN
      v_pago_id := COALESCE(NEW.mp_payment_id, 'reservation:' || NEW.id::text);
      SELECT COALESCE(NULLIF(TRIM(a.nombre_fiscal),''), NULLIF(TRIM(CONCAT(a.nombre, ' ', a.apellido)), ''), '—'), a.documento
        INTO v_alumno_nombre, v_alumno_doc
      FROM public.alumnos a WHERE a.id = NEW.alumno_id;
      SELECT e.title INTO v_evento_nombre
      FROM public.event_reservations r LEFT JOIN public.events e ON e.id = r.event_id
      WHERE r.id = NEW.reservation_id;

      -- Un pago = una fila de cola, aunque después cambie su identificador de Mercado Pago.
      IF NOT EXISTS (SELECT 1 FROM public.facturacion_cola q WHERE q.referencia_tipo = 'reservation_payment' AND q.referencia_id = NEW.id) THEN
      INSERT INTO public.facturacion_cola (
        source, pago_id, referencia_tipo, referencia_id, alumno_id, cliente_nombre, cliente_cuit, concepto,
        monto, moneda, segmento, metodo_pago, origen_registro, pagado_at, periodo_pago, periodo_operativo, ingreso
      ) VALUES (
        'reservation_payment', v_pago_id, 'reservation_payment', NEW.id, NEW.alumno_id,
        COALESCE(v_alumno_nombre, '—'), v_alumno_doc, CONCAT('Evento ', COALESCE(v_evento_nombre, '')),
        COALESCE(NEW.amount, 0)::numeric, COALESCE(NEW.currency, 'ARS'), 'viajes',
        COALESCE(NEW.payment_method, 'efectivo'), 'reservation',
        COALESCE(NEW.reviewed_at, NEW.created_at),
        date_trunc('month', (COALESCE(NEW.reviewed_at, NEW.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date,
        date_trunc('month', (COALESCE(NEW.reviewed_at, NEW.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date,
        'automatico'
      )
      ON CONFLICT (referencia_tipo, referencia_id, pago_id) DO NOTHING;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'facturacion_cola reserva %: %', NEW.id, SQLERRM;
    END;
  END IF;

  IF NEW.anulado_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.anulado_at IS NULL) THEN
    UPDATE public.facturacion_cola
    SET estado = 'excluida',
        notas = COALESCE(notas || ' | ', '') || 'Pago anulado: ' || COALESCE(NEW.anulado_motivo, ''),
        updated_at = now()
    WHERE referencia_tipo = 'reservation_payment' AND referencia_id = NEW.id AND estado = 'pendiente';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rebuild_facturacion_cola(p_since timestamp with time zone DEFAULT '2026-05-28 00:00:00+00'::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total_before int;
  v_total_after int;
  v_inserted_reservation int;
  v_reconciled int := 0;
  v_pid uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.is_super_admin(auth.uid())) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  SELECT COUNT(*) INTO v_total_before FROM public.facturacion_cola;

  INSERT INTO public.facturacion_cola (
    source, pago_id, referencia_tipo, referencia_id,
    alumno_id, cliente_nombre, cliente_cuit, concepto,
    monto, moneda, segmento, metodo_pago, origen_registro,
    pagado_at, periodo_pago, periodo_operativo
  )
  SELECT
    'suscripcion', s.mp_payment_id, 'suscripcion', s.id, s.alumno_id,
    COALESCE(NULLIF(TRIM(a.nombre_fiscal), ''), NULLIF(TRIM(CONCAT(a.nombre, ' ', a.apellido)), ''), '—'),
    a.documento,
    CONCAT('Suscripción ', COALESCE(p.nombre, '')),
    COALESCE(s.precio_final, s.precio_base, p.precio, 0)::numeric,
    COALESCE(p.moneda, 'ARS'),
    'escuela',
    COALESCE(s.metodo_pago, 'mercadopago'),
    s.origen_registro,
    COALESCE(s.updated_at, s.created_at),
    date_trunc('month', (COALESCE(s.updated_at, s.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date,
    date_trunc('month', (COALESCE(s.updated_at, s.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date
  FROM public.suscripciones s
  LEFT JOIN public.alumnos a ON a.id = s.alumno_id
  LEFT JOIN public.planes p ON p.id = s.plan_id
  WHERE s.mp_status = 'approved' AND s.mp_payment_id IS NOT NULL
    AND COALESCE(s.updated_at, s.created_at) >= p_since
    AND COALESCE(s.precio_final, s.precio_base, p.precio, 0) > 0
  ON CONFLICT (referencia_tipo, referencia_id, pago_id) DO NOTHING;

  -- Mensualidades manuales: SOLO si el pago fue confirmado explícitamente.
  INSERT INTO public.facturacion_cola (
    source, pago_id, referencia_tipo, referencia_id,
    alumno_id, cliente_nombre, cliente_cuit, concepto,
    monto, moneda, segmento, metodo_pago, origen_registro,
    pagado_at, periodo_pago, periodo_operativo
  )
  SELECT
    'suscripcion', 'manual:' || s.id::text, 'suscripcion', s.id, s.alumno_id,
    COALESCE(NULLIF(TRIM(a.nombre_fiscal), ''), NULLIF(TRIM(CONCAT(a.nombre, ' ', a.apellido)), ''), '—'),
    a.documento,
    CONCAT('Suscripción ', COALESCE(p.nombre, '')),
    COALESCE(s.precio_final, s.precio_base, p.precio, 0)::numeric,
    COALESCE(p.moneda, 'ARS'),
    'escuela',
    COALESCE(s.metodo_pago, 'manual'),
    s.origen_registro,
    s.pago_confirmado_at,
    date_trunc('month', (s.pago_confirmado_at AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date,
    COALESCE(
      date_trunc('month', s.fecha_inicio)::date,
      date_trunc('month', (s.pago_confirmado_at AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date
    )
  FROM public.suscripciones s
  LEFT JOIN public.alumnos a ON a.id = s.alumno_id
  LEFT JOIN public.planes p ON p.id = s.plan_id
  WHERE s.estado = 'activa'
    AND s.mp_payment_id IS NULL
    AND s.metodo_pago IN ('efectivo','transferencia','manual','deposito','otro')
    AND s.pago_confirmado_at IS NOT NULL
    AND s.pago_confirmado_at >= p_since
    AND COALESCE(s.precio_final, s.precio_base, p.precio, 0) > 0
  ON CONFLICT (referencia_tipo, referencia_id, pago_id) DO NOTHING;

  INSERT INTO public.facturacion_cola (
    source, pago_id, referencia_tipo, referencia_id,
    alumno_id, cliente_nombre, cliente_cuit, concepto,
    monto, moneda, segmento, metodo_pago, origen_registro,
    pagado_at, periodo_pago, periodo_operativo
  )
  SELECT
    'reservation_payment',
    COALESCE(rp.mp_payment_id, 'reservation:' || rp.id::text),
    'reservation_payment',
    rp.id,
    rp.alumno_id,
    COALESCE(NULLIF(TRIM(a.nombre_fiscal), ''), NULLIF(TRIM(CONCAT(a.nombre, ' ', a.apellido)), ''), '—'),
    a.documento,
    CONCAT('Evento ', COALESCE(e.title, '')),
    COALESCE(rp.amount, 0)::numeric,
    COALESCE(rp.currency, 'ARS'),
    'viajes',
    COALESCE(rp.payment_method, 'efectivo'),
    'reservation',
    COALESCE(rp.reviewed_at, rp.created_at),
    date_trunc('month', (COALESCE(rp.reviewed_at, rp.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date,
    date_trunc('month', (COALESCE(rp.reviewed_at, rp.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date
  FROM public.reservation_payments rp
  LEFT JOIN public.alumnos a ON a.id = rp.alumno_id
  LEFT JOIN public.event_reservations r ON r.id = rp.reservation_id
  LEFT JOIN public.events e ON e.id = r.event_id
  WHERE rp.status = 'validado'
    AND rp.anulado_at IS NULL
    AND COALESCE(rp.reviewed_at, rp.created_at) >= p_since
    AND COALESCE(rp.amount, 0) > 0
    AND NOT EXISTS (SELECT 1 FROM public.facturacion_cola q WHERE q.referencia_tipo = 'reservation_payment' AND q.referencia_id = rp.id)
  ON CONFLICT (referencia_tipo, referencia_id, pago_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted_reservation = ROW_COUNT;

  -- Conciliación idempotente: filas pendientes cuyo pago de origen cambió de importe o moneda.
  FOR v_pid IN
    SELECT DISTINCT q.referencia_id
    FROM public.facturacion_cola q
    JOIN public.reservation_payments rp ON rp.id = q.referencia_id
    WHERE q.referencia_tipo = 'reservation_payment' AND q.estado = 'pendiente'
      AND NOT q.excluida_facturacion AND q.factura_id IS NULL
      AND q.auto_estado NOT IN ('emitiendo','facturada')
      AND rp.status = 'validado' AND rp.anulado_at IS NULL AND COALESCE(rp.amount, 0) > 0
      AND (q.monto IS DISTINCT FROM rp.amount::numeric OR upper(q.moneda) IS DISTINCT FROM upper(COALESCE(rp.currency, 'ARS')))
  LOOP
    v_reconciled := v_reconciled + public._fact_cola_sync_reservation_payment(v_pid, 'actualizacion_de_cola', false);
  END LOOP;

  SELECT COUNT(*) INTO v_total_after FROM public.facturacion_cola;

  RETURN jsonb_build_object(
    'before', v_total_before,
    'after', v_total_after,
    'delta', v_total_after - v_total_before,
    'reservation_payments_inserted', v_inserted_reservation,
    'inserted', v_total_after - v_total_before,
    'reconciled', v_reconciled
  );
END;
$function$;

-- Clasificación inicial: SOLO filas pendientes, sin excluir y sin comprobante. Cambia el circuito y el estado
-- informativo (deja de contarse como error). No cambia importes ni toca filas facturadas, excluidas o en emisión.
UPDATE public.facturacion_cola q
   SET circuito = 'control_moneda_extranjera',
       auto_estado = 'moneda_no_soportada_automaticamente',
       auto_motivo = format('control_moneda_extranjera: viaje internacional cobrado en %s; fuera de la facturación automática en pesos, sujeto a revisión fiscal manual', upper(q.moneda))
 WHERE q.estado = 'pendiente' AND NOT q.excluida_facturacion AND q.factura_id IS NULL
   AND q.auto_estado IN ('error_manual','moneda_no_soportada_automaticamente')
   AND q.circuito <> 'control_moneda_extranjera'
   AND public._fact_cola_circuito(q.source, q.referencia_tipo, q.referencia_id, q.moneda) = 'control_moneda_extranjera';
