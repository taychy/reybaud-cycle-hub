-- Vista de lectura del control fiscal por emisor.
-- Cada comprobante cuenta una sola vez por emisor + CAE válido (14 dígitos, normalizado),
-- prefiriendo el registro de la app sobre el histórico importado, aunque tipo_comprobante sea NULL.
-- Un histórico sin CAE solo se descarta si su identidad fiscal completa (tipo, punto de venta y número)
-- coincide con exactamente un comprobante de la app; nunca se colapsa por importe.
-- Fecha fiscal: fecha del comprobante; si falta, fecha de emisión en hora de Argentina.
-- Ventanas dinámicas hasta hoy (Argentina): últimos 12 meses (sin repetir el día de borde) y año calendario.
CREATE OR REPLACE VIEW public.emisor_facturado_anual WITH (security_invoker = true) AS
WITH periodo AS (
  SELECT h.d AS hasta,
         (h.d - '1 year'::interval)::date AS m12_excl,
         date_trunc('year', h.d::timestamp)::date AS cal_desde
    FROM (SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS d) h
), current_limits AS (
  SELECT DISTINCT ON (categoria) categoria, vigencia_desde, ingresos_brutos_limite
    FROM monotributo_categoria_parametros
   WHERE vigencia_desde <= CURRENT_DATE
   ORDER BY categoria, vigencia_desde DESC
), max_regimen AS (
  SELECT max(ingresos_brutos_limite) AS limite_max_regimen FROM current_limits
), docs AS (
  SELECT 1 AS prio, 'app'::text AS fuente, false AS es_nc_app, f.id, f.emisor_id,
         regexp_replace(COALESCE(f.cae, ''), '\D', '', 'g') AS cae_norm,
         f.tipo_comprobante AS tipo,
         CASE WHEN f.numero_comprobante ~ '^\d{1,5}-\d{1,8}$' THEN split_part(f.numero_comprobante, '-', 1)::integer END AS pv,
         CASE WHEN f.numero_comprobante ~ '^\d{1,5}-\d{1,8}$' THEN split_part(f.numero_comprobante, '-', 2)::bigint END AS nro,
         COALESCE(f.fecha_comprobante, (f.fecha_emision AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) AS fecha,
         CASE WHEN f.tipo_comprobante = ANY (ARRAY[3, 8, 13]) THEN - f.monto ELSE f.monto END AS neto
    FROM facturas f
   WHERE f.estado = 'emitida'
  UNION ALL
  SELECT 2, 'app', true, nc.id, nc.emisor_id,
         regexp_replace(COALESCE(nc.cae, ''), '\D', '', 'g'),
         nc.tipo_comprobante,
         CASE WHEN nc.numero_comprobante ~ '^\d{1,5}-\d{1,8}$' THEN split_part(nc.numero_comprobante, '-', 1)::integer END,
         CASE WHEN nc.numero_comprobante ~ '^\d{1,5}-\d{1,8}$' THEN split_part(nc.numero_comprobante, '-', 2)::bigint END,
         (nc.fecha_emision AT TIME ZONE 'America/Argentina/Buenos_Aires')::date,
         - nc.monto
    FROM notas_credito nc
   WHERE nc.estado = 'emitida'
  UNION ALL
  SELECT 3, 'historico', false, h.id, h.emisor_id,
         regexp_replace(COALESCE(h.cae, ''), '\D', '', 'g'),
         h.tipo_comprobante::integer, h.punto_venta, h.numero_comprobante,
         h.fecha_emision,
         CASE WHEN h.clase = 'nota_credito' THEN - h.importe_total ELSE h.importe_total END
    FROM fiscal_historical_documents h
), con_cae AS (
  SELECT d.*, row_number() OVER (PARTITION BY d.emisor_id, d.cae_norm ORDER BY d.prio, d.id) AS rn
    FROM docs d
   WHERE d.cae_norm ~ '^\d{14}$'
), hist_sin_cae AS (
  SELECT d.* FROM docs d WHERE d.fuente = 'historico' AND d.cae_norm !~ '^\d{14}$'
), contados AS (
  SELECT c.emisor_id, c.fuente, c.es_nc_app, c.fecha, c.neto FROM con_cae c WHERE c.rn = 1
  UNION ALL
  SELECT s.emisor_id, s.fuente, s.es_nc_app, s.fecha, s.neto
    FROM hist_sin_cae s
   WHERE NOT (
     s.tipo IS NOT NULL AND s.pv IS NOT NULL AND s.nro IS NOT NULL
     AND (SELECT count(*) FROM con_cae a
           WHERE a.rn = 1 AND a.fuente = 'app' AND a.emisor_id = s.emisor_id
             AND a.tipo = s.tipo AND a.pv = s.pv AND a.nro = s.nro) = 1
     AND (SELECT count(*) FROM hist_sin_cae o
           WHERE o.emisor_id = s.emisor_id AND o.tipo = s.tipo AND o.pv = s.pv AND o.nro = s.nro) = 1
   )
), agg AS (
  SELECT c.emisor_id,
         COALESCE(sum(c.neto) FILTER (WHERE c.fuente = 'app' AND c.fecha > p.m12_excl), 0::numeric) AS app_12m,
         COALESCE(sum(c.neto) FILTER (WHERE c.fuente = 'historico' AND c.fecha > p.m12_excl), 0::numeric) AS hist_12m,
         COALESCE(sum(- c.neto) FILTER (WHERE c.es_nc_app AND c.fecha > p.m12_excl), 0::numeric) AS nc_app_12m,
         COALESCE(sum(c.neto) FILTER (WHERE c.fuente = 'app' AND c.fecha >= p.cal_desde), 0::numeric) AS app_cal,
         COALESCE(sum(c.neto) FILTER (WHERE c.fuente = 'historico' AND c.fecha >= p.cal_desde), 0::numeric) AS hist_cal,
         COALESCE(sum(- c.neto) FILTER (WHERE c.es_nc_app AND c.fecha >= p.cal_desde), 0::numeric) AS nc_app_cal
    FROM contados c CROSS JOIN periodo p
   WHERE c.fecha IS NOT NULL AND c.fecha <= p.hasta
   GROUP BY c.emisor_id
), base AS (
  SELECT e.id AS emisor_id, e.nombre_fiscal, e.cuit, e.categoria_monotributo,
         cl.vigencia_desde AS limite_vigencia_desde,
         COALESCE(cl.ingresos_brutos_limite, e.limite_anual_ars) AS limite_anual_ars,
         COALESCE(a.app_12m, 0::numeric) AS facturado_app_12m,
         COALESCE(a.hist_12m, 0::numeric) AS facturado_historico_12m,
         COALESCE(a.app_12m, 0::numeric) + COALESCE(a.hist_12m, 0::numeric) AS facturado_anual,
         mr.limite_max_regimen,
         COALESCE(a.nc_app_12m, 0::numeric) AS notas_credito_app_12m,
         COALESCE(a.app_cal, 0::numeric) AS facturado_app_calendario,
         COALESCE(a.hist_cal, 0::numeric) AS facturado_historico_calendario,
         COALESCE(a.nc_app_cal, 0::numeric) AS notas_credito_app_calendario,
         p.cal_desde, p.m12_excl, p.hasta
    FROM emisores_fiscales e
    LEFT JOIN current_limits cl ON cl.categoria = e.categoria_monotributo
    LEFT JOIN agg a ON a.emisor_id = e.id
   CROSS JOIN max_regimen mr
   CROSS JOIN periodo p
)
SELECT emisor_id, nombre_fiscal, cuit, categoria_monotributo, limite_vigencia_desde, limite_anual_ars,
       facturado_app_12m, facturado_historico_12m, facturado_anual, limite_max_regimen,
       CASE WHEN limite_anual_ars IS NULL OR limite_anual_ars = 0::numeric THEN NULL::numeric
            ELSE round(facturado_anual / limite_anual_ars * 100::numeric, 2) END AS porcentaje_uso,
       CASE WHEN limite_anual_ars IS NULL OR limite_anual_ars = 0::numeric THEN NULL::numeric
            ELSE GREATEST(limite_anual_ars - facturado_anual, 0::numeric) END AS cupo_disponible,
       CASE WHEN limite_anual_ars IS NULL OR limite_anual_ars = 0::numeric THEN NULL::numeric
            ELSE GREATEST(facturado_anual - limite_anual_ars, 0::numeric) END AS exceso_categoria,
       COALESCE((SELECT cl2.categoria FROM current_limits cl2
                  WHERE b.facturado_anual <= cl2.ingresos_brutos_limite
                  ORDER BY cl2.ingresos_brutos_limite LIMIT 1), 'FUERA_REGIMEN'::text) AS categoria_por_ingresos,
       GREATEST(COALESCE(limite_max_regimen, 0::numeric) - facturado_anual, 0::numeric) AS disponible_hasta_max_regimen,
       notas_credito_app_12m,
       facturado_app_calendario,
       facturado_historico_calendario,
       facturado_app_calendario + facturado_historico_calendario AS facturado_calendario,
       notas_credito_app_calendario,
       cal_desde AS calendario_desde,
       (m12_excl + 1) AS periodo_12m_desde,
       hasta AS periodo_hasta
  FROM base b;
