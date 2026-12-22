CREATE OR REPLACE FUNCTION public.get_public_class_schedule()
RETURNS TABLE(sede text, dia_semana int, hora_inicio time, hora_fin time, grupos text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH dias AS (
    SELECT (((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) + n) AS fecha
    FROM generate_series(0, 13) AS n
  ),
  ocurrencias AS (
    SELECT s.nombre AS sede_nombre, d.fecha AS f, a.hora_inicio AS h_ini, a.hora_fin AS h_fin, a.grupo AS grupo_txt
    FROM dias d
    JOIN public.agenda_grupal a
      ON public.agenda_grupal_ocurre(a.tipo_clase, a.fecha, a.dia_semana::int, a.vigente_desde,
                                     a.vigente_hasta, a.fechas_excluidas, a.activo, d.fecha)
    JOIN public.sedes s ON s.id = a.sede_id AND s.activa
    WHERE a.activo
      AND (
        COALESCE(a.tipo_clase, 'recurrente') = 'recurrente'
        OR (
          a.tipo_clase = 'puntual'
          AND a.serie_origen_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.agenda_grupal p
            WHERE p.id = a.serie_origen_id
              AND p.activo
              AND COALESCE(p.tipo_clase, 'recurrente') = 'recurrente'
              AND a.fecha = ANY (COALESCE(p.fechas_excluidas, '{}'::date[]))
          )
        )
      )
  ),
  vigentes AS (
    SELECT o.*
    FROM ocurrencias o
    WHERE o.f <> DATE '2026-12-25'
      AND NOT (
        lower(btrim(o.sede_nombre)) IN ('kdt', 'parque sarmiento')
        AND (
          o.f IN (DATE '2026-12-24', DATE '2026-12-31')
          OR (
            o.f BETWEEN DATE '2027-01-01' AND DATE '2027-01-31'
            AND EXTRACT(ISODOW FROM o.f) BETWEEN 1 AND 5
            AND o.h_ini < TIME '17:00'
          )
        )
      )
  ),
  tokens AS (
    SELECT v.sede_nombre, EXTRACT(DOW FROM v.f)::int AS dow, v.h_ini, v.h_fin,
           CASE upper(btrim(t.tok))
             WHEN 'G1' THEN 'G1' WHEN 'G2' THEN 'G2' WHEN 'G3' THEN 'G3' WHEN 'G4' THEN 'G4'
             WHEN 'INICIAL' THEN 'Inicial'
           END AS g
    FROM vigentes v
    CROSS JOIN LATERAL regexp_split_to_table(COALESCE(v.grupo_txt, ''), '[,/·]') AS t(tok)
  )
  SELECT k.sede_nombre, k.dow, k.h_ini, k.h_fin, array_agg(DISTINCT k.g ORDER BY k.g)
  FROM tokens k
  WHERE k.g IS NOT NULL
  GROUP BY k.sede_nombre, k.dow, k.h_ini, k.h_fin
  ORDER BY k.sede_nombre, k.dow, k.h_ini, k.h_fin;
$$;

REVOKE ALL ON FUNCTION public.get_public_class_schedule() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_class_schedule() TO anon, authenticated;