-- PENDIENTE: NO aplicado en Lovable Cloud. Regla aprobada: 3+ meses de mensualidad impaga
-- => señal "revisar continuidad" para revisión humana. Nunca cobra, cancela, da de baja,
-- envía avisos ni modifica deuda/históricos. Reutiliza vw_cuenta_corriente_movimientos.

CREATE OR REPLACE FUNCTION public._unpaid_monthly_months(_alumno_id uuid)
RETURNS TABLE(mes date, monto numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH items AS (
    SELECT coalesce((m.referencia_extra->>'suscripcion_id')::uuid, m.fuente_id) AS sid,
           sum(coalesce(m.debe,0) - coalesce(m.haber,0)) AS saldo
    FROM vw_cuenta_corriente_movimientos m
    WHERE m.alumno_id = _alumno_id AND m.moneda = 'ARS'
      AND (m.fuente_tabla = 'suscripciones' OR (m.fuente_tabla = 'mp_account_movements' AND m.referencia_extra ? 'suscripcion_id'))
    GROUP BY 1),
  credito AS (SELECT coalesce(-sum(saldo),0) AS c FROM items WHERE saldo < -0.01),
  deu AS (  -- un mes cuenta una vez aunque tenga 2 planes
    SELECT date_trunc('month', s.fecha_inicio)::date AS mes, sum(i.saldo) AS monto
    FROM items i JOIN suscripciones s ON s.id = i.sid JOIN planes p ON p.id = s.plan_id
    WHERE i.saldo > 0.01 AND p.tipo = 'suscripcion' AND p.categoria <> 'pausa'
      AND coalesce(p.tipo_consumo,'') <> 'clases'
      AND s.cancelada_at IS NULL AND s.estado::text NOT IN ('cancelada','pendiente_verificacion')
      AND coalesce(s.precio_final, s.precio_base, 0) > 0
      AND s.fecha_inicio <= (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
    GROUP BY 1),
  fifo AS (SELECT d.mes, d.monto, sum(d.monto) OVER (ORDER BY d.mes) AS acum FROM deu d)
  -- saldo a favor no aplicado cubre primero los meses más viejos
  SELECT f.mes, round(least(f.monto, f.acum - c.c), 2)
  FROM fifo f, credito c WHERE f.acum > c.c + 0.01 ORDER BY f.mes;
$$;
REVOKE ALL ON FUNCTION public._unpaid_monthly_months(uuid) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.continuity_review_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alumno_id uuid NOT NULL REFERENCES public.alumnos(id),
  estado text NOT NULL DEFAULT 'pendiente_revision' CHECK (estado IN ('pendiente_revision','en_evaluacion','decidido')),
  meses_impagos int NOT NULL, monto_pendiente numeric NOT NULL, periodos date[] NOT NULL,
  student_motivo text CHECK (student_motivo IN ('economico','salud','personal','otro')),
  student_comentario text CHECK (char_length(student_comentario) <= 500),
  student_submitted_at timestamptz,
  admin_decision text, admin_motivo text, decided_by uuid, decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS continuity_review_one_open ON public.continuity_review_cases(alumno_id) WHERE estado <> 'decidido';
GRANT SELECT ON public.continuity_review_cases TO authenticated;
GRANT ALL ON public.continuity_review_cases TO service_role;
ALTER TABLE public.continuity_review_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read continuity cases" ON public.continuity_review_cases FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));
-- Sin políticas de escritura: todo cambio pasa por las RPC de abajo.

CREATE TABLE IF NOT EXISTS public.continuity_review_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.continuity_review_cases(id),
  accion text NOT NULL, detalle jsonb, actor uuid, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.continuity_review_log TO authenticated;
GRANT ALL ON public.continuity_review_log TO service_role;
ALTER TABLE public.continuity_review_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read continuity log" ON public.continuity_review_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Abre (idempotente) el caso si hay >=3 meses; refresca montos de un caso abierto. No toca deuda.
CREATE OR REPLACE FUNCTION public._continuity_sync(_alumno_id uuid)
RETURNS public.continuity_review_cases LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; tot numeric; per date[]; c public.continuity_review_cases;
BEGIN
  SELECT count(*), coalesce(sum(monto),0), coalesce(array_agg(mes ORDER BY mes), '{}') INTO n, tot, per
  FROM public._unpaid_monthly_months(_alumno_id);
  SELECT * INTO c FROM continuity_review_cases WHERE alumno_id = _alumno_id AND estado <> 'decidido' FOR UPDATE;
  IF FOUND THEN
    UPDATE continuity_review_cases SET meses_impagos = n, monto_pendiente = tot, periodos = per, updated_at = now()
      WHERE id = c.id RETURNING * INTO c;
  ELSIF n >= 3 THEN
    INSERT INTO continuity_review_cases(alumno_id, meses_impagos, monto_pendiente, periodos)
      VALUES (_alumno_id, n, tot, per) ON CONFLICT DO NOTHING RETURNING * INTO c;
    IF c.id IS NOT NULL THEN INSERT INTO continuity_review_log(case_id, accion, detalle) VALUES (c.id, 'abierto', jsonb_build_object('meses', n)); END IF;
  END IF;
  RETURN c;
END $$;
REVOKE ALL ON FUNCTION public._continuity_sync(uuid) FROM PUBLIC, anon, authenticated;

-- Alumno: solo su propia ficha (auth.uid()).
CREATE OR REPLACE FUNCTION public.get_my_continuity_notice()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a uuid; c public.continuity_review_cases;
BEGIN
  SELECT id INTO a FROM alumnos WHERE user_id = auth.uid() LIMIT 1;
  IF a IS NULL THEN RETURN NULL; END IF;
  c := public._continuity_sync(a);
  IF c.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('meses', c.meses_impagos, 'monto', c.monto_pendiente, 'explicado', c.student_submitted_at IS NOT NULL);
END $$;

CREATE OR REPLACE FUNCTION public.submit_continuity_explanation(_motivo text, _comentario text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a uuid; c public.continuity_review_cases;
BEGIN
  IF _motivo NOT IN ('economico','salud','personal','otro') THEN RAISE EXCEPTION 'INVALID_MOTIVO'; END IF;
  IF char_length(coalesce(_comentario,'')) > 500 THEN RAISE EXCEPTION 'COMMENT_TOO_LONG'; END IF;
  SELECT id INTO a FROM alumnos WHERE user_id = auth.uid() LIMIT 1;
  IF a IS NULL THEN RAISE EXCEPTION 'NOT_STUDENT'; END IF;
  SELECT * INTO c FROM continuity_review_cases WHERE alumno_id = a AND estado <> 'decidido' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_OPEN_CASE'; END IF;
  IF c.student_submitted_at IS NOT NULL THEN RETURN false; END IF; -- envío único
  UPDATE continuity_review_cases SET student_motivo = _motivo, student_comentario = nullif(trim(_comentario),''),
    student_submitted_at = now(), updated_at = now() WHERE id = c.id;
  INSERT INTO continuity_review_log(case_id, accion, detalle, actor) VALUES (c.id, 'explicacion_alumno', jsonb_build_object('motivo', _motivo), auth.uid());
  RETURN true;
END $$;

-- Admin: escanea alumnos activos con deuda y lista casos. Solo lectura de deuda.
CREATE OR REPLACE FUNCTION public.admin_list_continuity_reviews()
RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  FOR r IN SELECT DISTINCT s.alumno_id FROM suscripciones s WHERE s.cancelada_at IS NULL
           AND s.estado::text IN ('pendiente','vencida','pago_pendiente','acceso_pausado')
  LOOP PERFORM public._continuity_sync(r.alumno_id); END LOOP;
  RETURN QUERY SELECT to_jsonb(c) || jsonb_build_object('alumno_nombre', trim(coalesce(a.nombre,'')||' '||coalesce(a.apellido,'')))
    FROM continuity_review_cases c JOIN alumnos a ON a.id = c.alumno_id ORDER BY (c.estado='decidido'), c.created_at DESC;
END $$;

CREATE OR REPLACE FUNCTION public.admin_record_continuity_decision(_case_id uuid, _estado text, _decision text, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _estado NOT IN ('en_evaluacion','decidido') THEN RAISE EXCEPTION 'INVALID_ESTADO'; END IF;
  IF char_length(trim(coalesce(_motivo,''))) < 5 THEN RAISE EXCEPTION 'MOTIVO_REQUIRED'; END IF;
  IF _estado = 'decidido' AND char_length(trim(coalesce(_decision,''))) = 0 THEN RAISE EXCEPTION 'DECISION_REQUIRED'; END IF;
  UPDATE continuity_review_cases SET estado = _estado, admin_motivo = trim(_motivo),
    admin_decision = CASE WHEN _estado='decidido' THEN trim(_decision) ELSE admin_decision END,
    decided_by = CASE WHEN _estado='decidido' THEN auth.uid() END,
    decided_at = CASE WHEN _estado='decidido' THEN now() END, updated_at = now()
  WHERE id = _case_id AND estado <> 'decidido';
  IF NOT FOUND THEN RAISE EXCEPTION 'CASE_NOT_OPEN'; END IF;
  INSERT INTO continuity_review_log(case_id, accion, detalle, actor)
    VALUES (_case_id, _estado, jsonb_build_object('decision', _decision, 'motivo', _motivo), auth.uid());
  -- Registrar una decisión NO cancela suscripciones ni modifica deuda.
END $$;

REVOKE ALL ON FUNCTION public.get_my_continuity_notice(), public.submit_continuity_explanation(text,text),
  public.admin_list_continuity_reviews(), public.admin_record_continuity_decision(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_continuity_notice(), public.submit_continuity_explanation(text,text),
  public.admin_list_continuity_reviews(), public.admin_record_continuity_decision(uuid,text,text,text) TO authenticated;
