-- Oferta individual de pausa: bloquea (motivo `debito_externo`) al generar el enlace y al aceptar o reintentar cuando hay un
-- indicio real de débito recurrente externo de Mercado Pago sin baja verificada: una recurrencia vinculada al alumno en
-- mp_preapprovals (confirmada o detectada, no ignorada) o una suscripción con preapproval autorizado o pendiente.
-- La vinculación no prueba que el débito siga activo: solo exige revisión de Administración antes de ofrecer la pausa.
-- Solo reemplaza _pausa_oferta_estado (lectura). No toca datos, la programación manual, importes, cuotas ni meses.
CREATE OR REPLACE FUNCTION public._pausa_oferta_estado(p_alumno_id uuid, p_ini date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_vig text[] := ARRAY['activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','conciliado'];
  v_hoy date := public._pausa_hoy();
  v_fin date := (p_ini + interval '1 month - 1 day')::date;
  v_alu record; v_plan record; v_conf record; v_ret record;
  v_precio numeric; v_gen text; v_bloqueo text; v_detalle text; v_base jsonb; v_estado text; v_n int;
BEGIN
  SELECT a.id, a.nombre, a.apellido, a.estado INTO v_alu FROM public.alumnos a WHERE a.id = p_alumno_id;
  SELECT p.id, p.nombre, COALESCE(p.precio, 0) AS precio, COALESCE(p.moneda, 'ARS') AS moneda INTO v_plan
  FROM public.planes p WHERE p.categoria = 'pausa' AND p.activo IS NOT FALSE
  ORDER BY p.created_at ASC LIMIT 1;
  IF v_alu.id IS NULL OR v_plan.id IS NULL OR p_ini IS NULL OR p_ini <> date_trunc('month', p_ini)::date THEN
    RETURN jsonb_build_object('ok', true, 'oferta_estado', 'bloqueada', 'bloqueo', 'inconsistente');
  END IF;

  SELECT h.precio_nuevo INTO v_precio FROM public.precio_historial h
  WHERE h.plan_id = v_plan.id AND h.fecha_vigencia <= p_ini
  ORDER BY h.fecha_vigencia DESC, h.fecha_cambio DESC LIMIT 1;
  v_precio := COALESCE(v_precio, v_plan.precio);

  SELECT p.id, p.nombre INTO v_ret
  FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = p_alumno_id AND p.categoria IN ('grupal','pista')
    AND COALESCE(p.es_programa_cerrado, false) = false
    AND s.estado <> 'cancelada' AND s.fecha_inicio < p_ini
  ORDER BY s.fecha_fin DESC NULLS LAST, (p.categoria = 'grupal') DESC, s.created_at DESC LIMIT 1;

  v_base := jsonb_build_object('ok', true,
    'alumno', btrim(COALESCE(v_alu.nombre, '') || ' ' || COALESCE(v_alu.apellido, '')),
    'periodo_inicio', p_ini, 'periodo_fin', v_fin,
    'plan_pausa', v_plan.nombre, 'precio', v_precio, 'moneda', v_plan.moneda,
    'plan_retorno', v_ret.nombre, '_plan_id', v_plan.id, '_ret_id', v_ret.id);

  -- Bloqueos generales (valen también para una cuota de pausa que ya existe y sigue impaga).
  IF v_alu.estado = 'inactivo' THEN
    v_gen := 'alumno_inactivo';
  ELSIF EXISTS (SELECT 1 FROM public.bajas_solicitudes b WHERE b.alumno_id = p_alumno_id AND b.estado IN ('solicitada','programada')) THEN
    v_gen := 'baja';
  ELSIF EXISTS (SELECT 1 FROM public.suscripciones s WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL
                  AND s.estado = ANY(v_vig) AND COALESCE(s.auto_cobro_activo, false)) THEN
    v_gen := 'cobro_automatico';
  -- Indicio de débito recurrente externo de Mercado Pago sin baja verificada (no prueba que siga activo): lo revisa Administración.
  ELSIF EXISTS (SELECT 1 FROM public.mp_preapprovals m
                 WHERE m.alumno_id = p_alumno_id AND m.estado IN ('confirmado','detectado'))
     OR EXISTS (SELECT 1 FROM public.suscripciones s
                 WHERE s.alumno_id = p_alumno_id AND s.mp_preapproval_id IS NOT NULL
                   AND lower(COALESCE(s.mp_preapproval_status, '')) IN ('authorized','pending')) THEN
    v_gen := 'debito_externo';
  END IF;

  SELECT count(*) INTO v_n
  FROM public.suscripciones s
  WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL AND s.estado = ANY(v_vig)
    AND (s.fecha_inicio IS NULL OR s.fecha_inicio <= v_fin)
    AND (s.fecha_fin IS NULL OR s.fecha_fin >= p_ini);

  SELECT s.id, s.estado, s.fecha_inicio, s.fecha_fin, COALESCE(s.precio_final, s.precio_base) AS importe,
         p.nombre, p.categoria INTO v_conf
  FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL AND s.estado = ANY(v_vig)
    AND (s.fecha_inicio IS NULL OR s.fecha_inicio <= v_fin)
    AND (s.fecha_fin IS NULL OR s.fecha_fin >= p_ini)
  ORDER BY (p.categoria = 'pausa') DESC, s.created_at LIMIT 1;

  IF v_conf.id IS NOT NULL AND v_conf.categoria = 'pausa' THEN
    -- Una sola cuota de pausa, por el mes exacto y sin otra cuota superpuesta; si no, lo revisa Administración.
    IF v_n <> 1 OR v_conf.fecha_inicio IS DISTINCT FROM p_ini OR v_conf.fecha_fin IS DISTINCT FROM v_fin THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', 'inconsistente');
    END IF;
    v_base := v_base || jsonb_build_object('suscripcion_id', v_conf.id, 'precio', COALESCE(v_conf.importe, v_precio));
    IF v_conf.estado IN ('activa','conciliado') THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'pagada');
    ELSIF v_conf.estado = 'pendiente_verificacion' THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'en_verificacion');
    ELSIF v_gen IS NOT NULL THEN
      RETURN v_base || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', v_gen);
    END IF;
    RETURN v_base || jsonb_build_object('oferta_estado', 'pendiente_pago');
  END IF;

  IF v_hoy >= p_ini THEN
    RETURN v_base || jsonb_build_object('oferta_estado', 'vencida');
  END IF;

  IF v_conf.id IS NOT NULL THEN
    v_bloqueo := 'cuota_existente'; v_detalle := v_conf.nombre;
  ELSIF v_gen IS NOT NULL THEN
    v_bloqueo := v_gen;
  ELSIF (SELECT count(DISTINCT m) FROM generate_series(1, 2) m
          WHERE EXISTS (SELECT 1 FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
                         WHERE s.alumno_id = p_alumno_id AND p.categoria = 'pausa' AND s.estado <> 'cancelada'
                           AND s.fecha_inicio <= (p_ini - make_interval(months => m) + interval '1 month - 1 day')::date
                           AND s.fecha_fin >= (p_ini - make_interval(months => m))::date)) = 2 THEN
    v_bloqueo := 'tope_dos_meses';
  END IF;

  IF v_bloqueo IS NOT NULL THEN
    RETURN v_base || jsonb_build_object('oferta_estado', 'bloqueada', 'bloqueo', v_bloqueo, 'detalle', v_detalle);
  END IF;
  RETURN v_base || jsonb_build_object('oferta_estado', 'disponible');
END;
$function$;
REVOKE ALL ON FUNCTION public._pausa_oferta_estado(uuid, date) FROM PUBLIC, anon, authenticated;
