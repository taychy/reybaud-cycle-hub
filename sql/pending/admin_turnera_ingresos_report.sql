-- PENDIENTE · NO EJECUTADO. Seguimiento de ingresos para AdminTurnera · Ingresos.
-- Solo lectura y solo administración. Devuelve por reserva: fecha, nombre de la reserva, estado, origen, canal de Instagram (solo etiqueta, nunca el enlace),
-- tipo de vínculo y señales de plan. Nunca email, teléfono, documento ni identificadores de fichas.
-- Espejo de src/lib/turneraIngresos.ts; mantener iguales. No atribuye ventas ni conversión.
CREATE OR REPLACE FUNCTION public.admin_turnera_ingresos_report(p_desde date, p_hasta date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE v jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Solo administración' USING ERRCODE = '42501';
  END IF;
  IF p_desde IS NULL OR p_hasta IS NULL OR p_hasta < p_desde OR p_hasta - p_desde > 366 THEN
    RAISE EXCEPTION 'Rango de fechas inválido' USING ERRCODE = '22023';
  END IF;

  WITH al AS (
    SELECT a.id, NULLIF(lower(btrim(a.email)), '') AS email, public.normalizar_telefono_ar(a.telefono) AS tel
    FROM public.alumnos a WHERE a.fusionada_en IS NULL
  ), subs AS (
    SELECT s.alumno_id, s.created_at, p.nombre AS plan,
           p.categoria AS tipo
    FROM public.suscripciones s JOIN public.planes p ON p.id = s.plan_id
    -- Solo grupal, asesoría y formación por categoría exacta: 'otro', pista, bonos y planes de prueba nunca cuentan.
    WHERE s.estado IN ('activa', 'finalizada')
      AND p.categoria IN ('grupal', 'asesoria', 'formacion')
      AND COALESCE(p.tipo_consumo, '') <> 'bono'
      AND p.nombre !~* '(\mtest\M|prueba|pista)'
  ), ev AS (
    SELECT r.id, r.fecha, r.created_at, r.estado_operativo, r.alumno_id,
           NULLIF(lower(btrim(r.email)), '') AS email, public.normalizar_telefono_ar(r.celular) AS tel,
           NULLIF(btrim(concat_ws(' ', r.nombre, r.apellido)), '') AS nombre,
           CASE WHEN r.origen_link ~* '[?&]utm_source=encuesta(&|#|$)' THEN 'encuesta'
                WHEN r.origen_link ~* '[?&]utm_source=whatsapp(&|#|$)' THEN 'whatsapp'
                ELSE 'sin_atribuir' END AS origen,
           -- Canal de Instagram: subconjunto de 'encuesta' (utm_content exacto). Reservas previas o sin etiqueta: NULL.
           CASE WHEN r.origen_link !~* '[?&]utm_source=encuesta(&|#|$)' THEN NULL
                WHEN r.origen_link ~* '[?&]utm_content=ig_bio(&|#|$)' THEN 'ig_bio'
                WHEN r.origen_link ~* '[?&]utm_content=ig_story(&|#|$)' THEN 'ig_story'
                WHEN r.origen_link ~* '[?&]utm_content=ig_dm(&|#|$)' THEN 'ig_dm' END AS canal
    FROM public.reservas_turnera r JOIN public.servicios_turnera sv ON sv.id = r.servicio_id
    WHERE (sv.tipo_actividad = 'evaluatoria' OR sv.slug = 'clase-evaluatoria')
      AND r.fecha BETWEEN p_desde AND p_hasta
  ), ev_m AS (
    SELECT ev.*,
           EXISTS (SELECT 1 FROM al WHERE al.id = ev.alumno_id) AS explicito_vigente,
           COALESCE((SELECT array_agg(al.id ORDER BY al.id) FROM al WHERE al.email = ev.email), '{}') AS em,
           COALESCE((SELECT array_agg(al.id ORDER BY al.id) FROM al WHERE al.tel = ev.tel), '{}') AS ph
    FROM ev
  ), ev_v AS (
    SELECT m.*,
           CASE WHEN m.alumno_id IS NOT NULL THEN CASE WHEN m.explicito_vigente THEN 'explicito' ELSE 'revisar' END
                WHEN cardinality(m.em) = 1 AND cardinality(m.ph) = 1 AND m.em = m.ph THEN 'sugerido'
                WHEN cardinality(m.em) + cardinality(m.ph) > 0 THEN 'revisar'
                ELSE 'sin_vinculo' END AS vinculo,
           CASE WHEN m.alumno_id IS NOT NULL AND m.explicito_vigente THEN m.alumno_id
                WHEN m.alumno_id IS NULL AND cardinality(m.em) = 1 AND cardinality(m.ph) = 1 AND m.em = m.ph THEN m.em[1] END AS vid
    FROM ev_m m
  ), pre AS (
    SELECT w.id, (w.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS fecha, w.nombre, w.estado,
           COALESCE((SELECT array_agg(al.id ORDER BY al.id) FROM al WHERE al.email = NULLIF(lower(btrim(w.email)), '')), '{}') AS em,
           COALESCE((SELECT array_agg(al.id ORDER BY al.id) FROM al WHERE al.tel = public.normalizar_telefono_ar(w.telefono)), '{}') AS ph
    FROM public.waitlist_template_entries w
    WHERE (w.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date BETWEEN p_desde AND p_hasta
  )
  SELECT jsonb_build_object(
    'evaluatorias', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', e.id, 'fecha', e.fecha, 'nombre', e.nombre, 'estado_operativo', e.estado_operativo,
        'origen', e.origen, 'canal', e.canal, 'vinculo', e.vinculo,
        -- Referencia: creación de la reserva (created_at), no la fecha de la clase ni la asistencia.
        'plan_previo', EXISTS (SELECT 1 FROM subs s WHERE s.alumno_id = e.vid AND s.created_at < e.created_at),
        'primer_plan_posterior', (
          SELECT jsonb_build_object('plan', s.plan, 'tipo', s.tipo,
                                    'fecha', (s.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date)
          FROM subs s WHERE s.alumno_id = e.vid AND s.created_at >= e.created_at
          ORDER BY s.created_at LIMIT 1)
      ) ORDER BY e.fecha, e.id) FROM ev_v e), '[]'::jsonb),
    'preinscriptos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'fecha', p.fecha, 'nombre', p.nombre, 'estado', p.estado,
        'vinculo', CASE WHEN cardinality(p.em) = 1 AND cardinality(p.ph) = 1 AND p.em = p.ph THEN 'sugerido'
                        WHEN cardinality(p.em) + cardinality(p.ph) > 0 THEN 'revisar' ELSE 'sin_vinculo' END,
        -- Señal de plan solo con coincidencia única y doble (email y teléfono, misma ficha); ante duda queda 'revisar' sin señal.
        'plan_a_revisar', cardinality(p.em) = 1 AND cardinality(p.ph) = 1 AND p.em = p.ph
                          AND EXISTS (SELECT 1 FROM subs s WHERE s.alumno_id = p.em[1])
      ) ORDER BY p.fecha, p.id) FROM pre p), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_turnera_ingresos_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_turnera_ingresos_report(date, date) TO authenticated;

-- Reversión: DROP FUNCTION IF EXISTS public.admin_turnera_ingresos_report(date, date);
