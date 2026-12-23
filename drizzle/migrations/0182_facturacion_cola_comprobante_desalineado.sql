-- Facturación: una fila conciliada no vuelve sola a la emisión automática si su comprobante sin emitir conserva otro importe.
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

  -- Un comprobante sin emitir que quedó con otro importe o moneda nunca se reintenta solo.
  IF EXISTS (SELECT 1 FROM public.facturas f
              WHERE f.facturacion_cola_id = r.id AND f.cae IS NULL
                AND (f.monto IS DISTINCT FROM r.monto OR upper(coalesce(f.moneda, 'ARS')) IS DISTINCT FROM upper(coalesce(r.moneda, 'ARS')))) THEN
    r.auto_estado := 'error_manual';
    r.auto_motivo := 'comprobante_desalineado: hay un comprobante sin emitir con otro importe o moneda que el cobro; revisar antes de facturar';
    RETURN r;
  END IF;

  r.auto_estado := 'pendiente';
  r.auto_motivo := NULL;
  RETURN r;
END;
$function$;
