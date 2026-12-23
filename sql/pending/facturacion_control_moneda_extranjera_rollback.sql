-- Reversión de 0181 y 0182: restaura las funciones previas y quita la conciliación. La columna circuito queda (inofensiva).
DROP TRIGGER IF EXISTS trg_reservation_payments_facturacion_sync ON public.reservation_payments;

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
BEGIN
  IF r.auto_estado IN ('emitiendo','facturada') THEN RETURN r; END IF;
  IF r.estado IN ('facturada','excluida','anulada') THEN r.auto_estado := r.estado; RETURN r; END IF;

  v_mes := date_trunc('month', (r.pagado_at AT TIME ZONE v_tz))::date;

  IF r.referencia_tipo = 'suscripcion' THEN
    SELECT s.cuenta_mp_id, s.fecha_inicio, s.fecha_fin INTO v_cuenta_ref, v_desde, v_hasta
    FROM public.suscripciones s WHERE s.id = r.referencia_id;
  ELSIF r.referencia_tipo IN ('reservation_payment','evento') THEN
    SELECT rp.cuenta_mp_id, e.date, coalesce(e.end_date, e.date) INTO v_cuenta_ref, v_desde, v_hasta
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

  IF upper(coalesce(r.moneda,'ARS')) <> 'ARS' THEN
    r.auto_estado := 'error_manual';
    r.auto_motivo := 'moneda_no_soportada_automaticamente: solo ARS en esta fase';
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
  ON CONFLICT (referencia_tipo, referencia_id, pago_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted_reservation = ROW_COUNT;

  SELECT COUNT(*) INTO v_total_after FROM public.facturacion_cola;

  RETURN jsonb_build_object(
    'before', v_total_before,
    'after', v_total_after,
    'delta', v_total_after - v_total_before,
    'reservation_payments_inserted', v_inserted_reservation
  );
END;
$function$;

UPDATE public.facturacion_cola SET auto_estado = 'error_manual', auto_motivo = 'moneda_no_soportada_automaticamente: solo ARS en esta fase' WHERE circuito = 'control_moneda_extranjera' AND estado = 'pendiente' AND auto_estado = 'moneda_no_soportada_automaticamente';
