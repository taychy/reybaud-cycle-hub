-- PENDIENTE · NO EJECUTADO. Horario regular público para /conecta e /ingreso.
-- Solo lectura. Proyección mínima: sede, día, franja y grupos. Sin personas, notas ni ids.
-- agenda_grupal sigue privada: esta función es la única vía pública y no acepta parámetros.
CREATE OR REPLACE FUNCTION public.get_public_class_schedule()
RETURNS TABLE (sede text, dia_semana int, hora_inicio time, hora_fin time, grupos text[])
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH dias AS (
    SELECT ((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + g)::date AS f
    FROM generate_series(0, 13) AS g
  ), ocurrencias AS (
    SELECT s.nombre AS sede, EXTRACT(DOW FROM d.f)::int AS dia, a.hora_inicio, a.hora_fin, btrim(gr) AS grupo
    FROM dias d
    JOIN public.agenda_grupal a
      ON COALESCE(a.tipo_clase, 'recurrente') = 'recurrente'
     AND public.agenda_grupal_ocurre(a.tipo_clase, a.fecha, a.dia_semana::int, a.vigente_desde, a.vigente_hasta, a.fechas_excluidas, a.activo, d.f)
    JOIN public.sedes s ON s.id = a.sede_id AND s.activa = true
    CROSS JOIN LATERAL regexp_split_to_table(COALESCE(a.grupo, ''), '[,/·]+') AS gr
    WHERE btrim(gr) <> ''
      AND a.grupo !~* 'formaci'                                   -- programa cerrado: no se publica
      AND d.f <> DATE '2026-12-25'                                -- cierre general
      AND NOT (d.f IN (DATE '2026-12-24', DATE '2026-12-31') AND s.nombre !~* 'villa\s*nueva')
      AND NOT (d.f BETWEEN DATE '2027-01-01' AND DATE '2027-01-31'
               AND EXTRACT(DOW FROM d.f) BETWEEN 1 AND 5
               AND a.hora_inicio < TIME '13:00'
               AND s.nombre ~* '(kdt|sarmiento)')                 -- mañanas hábiles de enero en KDT y Parque
  )
  SELECT o.sede, o.dia, o.hora_inicio, o.hora_fin, array_agg(DISTINCT o.grupo ORDER BY o.grupo)
  FROM ocurrencias o
  GROUP BY o.sede, o.dia, o.hora_inicio, o.hora_fin
  ORDER BY o.sede, o.dia, o.hora_inicio;
$$;

REVOKE ALL ON FUNCTION public.get_public_class_schedule() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_class_schedule() TO anon, authenticated;

-- Reversión: DROP FUNCTION IF EXISTS public.get_public_class_schedule();
