CREATE OR REPLACE FUNCTION public.alumno_mensualidades_pendientes(p_alumno_id uuid)
 RETURNS TABLE(suscripcion_id uuid, plan_id uuid, plan_nombre text, periodo_inicio date, periodo_fin date, importe numeric, saldo numeric, moneda text, estado text, es_historica boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_hoy date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  v_corte date;
BEGIN
  IF p_alumno_id IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501'; END IF;
  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (SELECT 1 FROM public.alumnos a WHERE a.id = p_alumno_id
               AND (a.user_id = auth.uid() OR lower(a.email) = lower(auth.email())))
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  -- es_historica es solo informativa (período terminado antes del mes anterior): no define ninguna política.
  v_corte := (date_trunc('month', v_hoy::timestamp) - interval '1 month')::date;
  RETURN QUERY
  SELECT q.sid, q.pid, q.pnombre, q.fi, q.ff, q.importe_total, q.saldo_real, q.cur, q.eff, q.hist
  FROM (
    SELECT DISTINCT ON (s.plan_id, s.fecha_fin)
      s.id AS sid, s.plan_id AS pid, p.nombre AS pnombre, s.fecha_inicio AS fi, s.fecha_fin AS ff,
      public.obligacion_monto('suscripcion', s.id) AS importe_total,
      x.saldo_real, v.currency AS cur, v.effective_status AS eff,
      (s.fecha_fin IS NOT NULL AND s.fecha_fin < v_corte) AS hist
    FROM public.vw_pagos_por_cobrar v
    JOIN public.suscripciones s ON s.id = v.item_id
    JOIN public.planes p ON p.id = s.plan_id
    CROSS JOIN LATERAL (SELECT public.obligacion_saldo_pendiente('suscripcion', s.id) AS saldo_real) x
    WHERE v.source = 'suscripcion'
      AND s.alumno_id = p_alumno_id
      AND x.saldo_real > 0.01
      AND p.nombre !~* '\mtest\M'
      -- Solo mensualidades reales: sin programas en cuotas, cursadas cerradas ni clases sueltas o bonos.
      AND COALESCE(p.tipo, 'suscripcion') = 'suscripcion'
      AND COALESCE(p.es_programa_cerrado, false) = false
      AND COALESCE(p.frecuencia, 'mensual') <> 'unico'
      AND COALESCE(p.tipo_consumo, 'mensual') = 'mensual'
    ORDER BY s.plan_id, s.fecha_fin, x.saldo_real ASC, s.created_at ASC
  ) q
  ORDER BY q.ff NULLS LAST, q.pnombre;
END $function$;