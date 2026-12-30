CREATE OR REPLACE FUNCTION public.auto_expire_subscription()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_categoria text;
BEGIN
  IF NEW.estado='activa' AND NEW.cancelada_at IS NULL
     AND NEW.fecha_fin IS NOT NULL AND NEW.fecha_fin < CURRENT_DATE THEN
    SELECT categoria INTO v_categoria FROM public.planes WHERE id = NEW.plan_id;
    IF COALESCE(v_categoria,'') <> 'pausa' THEN
      IF NEW.metodo_pago IS NOT NULL AND NEW.metodo_pago <> 'pendiente' THEN
        NEW.estado := 'finalizada';
      ELSE
        NEW.estado := 'vencida';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.check_duplicate_active_subscription()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_existing_id uuid;
  v_existing_cat text;
  v_operational_states text[] := ARRAY['activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado'];
  v_new_categoria text;
  v_prev text;
BEGIN
  IF NOT (NEW.estado = ANY(v_operational_states)) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.estado = NEW.estado THEN
    RETURN NEW;
  END IF;

  IF NEW.alumno_id IS NOT NULL THEN
    v_prev := current_setting('app.sub_internal', true);
    PERFORM set_config('app.sub_internal', 'on', true);
    UPDATE public.suscripciones s
    SET estado = CASE WHEN s.metodo_pago IS NOT NULL AND s.metodo_pago <> 'pendiente'
                        THEN 'finalizada' ELSE 'vencida' END,
        updated_at = now()
    FROM public.planes p
    WHERE s.plan_id = p.id
      AND s.alumno_id = NEW.alumno_id
      AND s.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND s.estado = 'activa'
      AND s.cancelada_at IS NULL
      AND s.fecha_fin IS NOT NULL
      AND s.fecha_fin < CURRENT_DATE
      AND COALESCE(p.categoria, '') <> 'pausa';
    PERFORM set_config('app.sub_internal', COALESCE(v_prev, ''), true);
  END IF;

  SELECT categoria INTO v_new_categoria FROM public.planes WHERE id = NEW.plan_id;

  IF v_new_categoria = 'asesoria' THEN
    RETURN NEW;
  END IF;

  IF v_new_categoria = 'pausa' THEN
    SELECT s.id INTO v_existing_id
    FROM public.suscripciones s
    WHERE s.alumno_id = NEW.alumno_id
      AND s.estado = ANY(v_operational_states)
      AND s.cancelada_at IS NULL
      AND s.id <> NEW.id
      AND (
        (s.fecha_inicio IS NULL OR NEW.fecha_fin    IS NULL OR s.fecha_inicio <= NEW.fecha_fin)
        AND
        (s.fecha_fin    IS NULL OR NEW.fecha_inicio IS NULL OR NEW.fecha_inicio <= s.fecha_fin)
      )
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      RAISE EXCEPTION 'DUPLICATE_ACTIVE_SUB: El alumno tiene otra suscripción vigente. El Plan Reducido (pausa) no puede convivir con otros planes (sub existente: %)', v_existing_id;
    END IF;
    RETURN NEW;
  END IF;

  IF v_new_categoria IN ('grupal','pista') THEN
    SELECT s.id, p.categoria INTO v_existing_id, v_existing_cat
    FROM public.suscripciones s
    JOIN public.planes p ON p.id = s.plan_id
    WHERE s.alumno_id = NEW.alumno_id
      AND s.estado = ANY(v_operational_states)
      AND s.cancelada_at IS NULL
      AND s.id <> NEW.id
      AND (
        p.categoria = v_new_categoria
        OR p.categoria = 'pausa'
      )
      AND (
        (s.fecha_inicio IS NULL OR NEW.fecha_fin    IS NULL OR s.fecha_inicio <= NEW.fecha_fin)
        AND
        (s.fecha_fin    IS NULL OR NEW.fecha_inicio IS NULL OR NEW.fecha_inicio <= s.fecha_fin)
      )
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      IF v_existing_cat = 'pausa' THEN
        RAISE EXCEPTION 'BLOCKED_BY_ACTIVE_PAUSA: El alumno tiene una pausa activa (sub existente: %). Cancelala antes de contratar otro plan.', v_existing_id;
      ELSE
        RAISE EXCEPTION 'DUPLICATE_GRUPAL_CATEGORY: El alumno ya tiene otra suscripción % vigente (sub existente: %)', v_new_categoria, v_existing_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_grupal_category_conflict()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_categoria text;
  v_existing record;
  v_conflict_cats text[];
  v_operational text[] := ARRAY['activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado'];
BEGIN
  IF NOT (NEW.estado = ANY(v_operational)) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.estado = NEW.estado AND OLD.plan_id = NEW.plan_id THEN
    RETURN NEW;
  END IF;

  SELECT categoria INTO v_categoria FROM public.planes WHERE id = NEW.plan_id;

  -- Decidir qué categorías son incompatibles con esta nueva sub
  IF v_categoria = 'grupal' THEN
    -- Grupal: incompatible con otro grupal y con pausa
    v_conflict_cats := ARRAY['grupal','pausa'];
  ELSIF v_categoria = 'pausa' THEN
    -- Pausa: incompatible con CUALQUIER otra sub deportiva (grupal/pista/asesoria) y con otra pausa
    v_conflict_cats := ARRAY['grupal','pista','asesoria','pausa'];
  ELSIF v_categoria IN ('pista','asesoria') THEN
    -- Pista/Asesoría: solo bloquean conflicto con pausa (entre sí son compatibles)
    v_conflict_cats := ARRAY['pausa'];
  ELSE
    RETURN NEW;
  END IF;

  SELECT s.id, p.nombre, p.categoria INTO v_existing
  FROM public.suscripciones s
  JOIN public.planes p ON p.id = s.plan_id
  WHERE s.alumno_id = NEW.alumno_id
    AND s.id <> NEW.id
    AND s.estado = ANY(v_operational)
    AND s.cancelada_at IS NULL
    AND p.categoria = ANY(v_conflict_cats)
    AND (
      NEW.fecha_fin IS NULL OR s.fecha_fin IS NULL
      OR (s.fecha_inicio <= NEW.fecha_fin AND s.fecha_fin >= NEW.fecha_inicio)
    )
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    IF v_categoria = 'pausa' THEN
      RAISE EXCEPTION 'PAUSA_BLOCKED_BY_ACTIVE_SUB: El alumno tiene un plan activo (%) que debe cancelarse para activar la pausa.', v_existing.nombre;
    ELSIF v_existing.categoria = 'pausa' THEN
      RAISE EXCEPTION 'BLOCKED_BY_ACTIVE_PAUSA: El alumno está en pausa. Hay que cancelar la pausa para activar otro plan.';
    ELSE
      RAISE EXCEPTION 'DUPLICATE_GRUPAL_CATEGORY: El alumno ya tiene un plan grupal activo (%) en este período. Solo puede tener un plan grupal a la vez.', v_existing.nombre;
    END IF;
  END IF;

  -- 2) Tope duro de duración para PAUSA: máx 62 días (~2 meses)
  IF v_categoria = 'pausa' AND NEW.fecha_inicio IS NOT NULL AND NEW.fecha_fin IS NOT NULL THEN
    IF (NEW.fecha_fin - NEW.fecha_inicio) > 62 THEN
      RAISE EXCEPTION 'PAUSA_TOO_LONG: La pausa no puede durar más de 2 meses (62 días).';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.close_previous_subscription_on_new()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_prev text;
BEGIN
  IF NEW.estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado')
     AND NEW.cancelada_at IS NULL THEN
    v_prev := current_setting('app.sub_internal', true);
    PERFORM set_config('app.sub_internal', 'on', true);
    UPDATE public.suscripciones
    SET estado = CASE WHEN metodo_pago IS NOT NULL AND metodo_pago <> 'pendiente'
                        THEN 'finalizada' ELSE 'vencida' END,
        updated_at = now()
    WHERE alumno_id = NEW.alumno_id AND plan_id = NEW.plan_id AND id <> NEW.id
      AND estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado')
      AND cancelada_at IS NULL AND fecha_fin < CURRENT_DATE
      AND (NEW.fecha_inicio IS NULL OR fecha_fin < NEW.fecha_inicio);
    PERFORM set_config('app.sub_internal', COALESCE(v_prev, ''), true);
  END IF;
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.normalize_suscripcion_periodo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cat text;
  v_cerrado boolean;
BEGIN
  IF NEW.fecha_inicio IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.categoria, COALESCE(p.es_programa_cerrado, false)
    INTO v_cat, v_cerrado
  FROM public.planes p
  WHERE p.id = NEW.plan_id;

  -- Pausas y programas cerrados conservan sus fechas propias
  IF COALESCE(v_cat, '') = 'pausa' OR COALESCE(v_cerrado, false) THEN
    RETURN NEW;
  END IF;

  NEW.fecha_inicio := date_trunc('month', NEW.fecha_inicio)::date;
  NEW.fecha_fin := (date_trunc('month', NEW.fecha_inicio) + INTERVAL '1 month - 1 day')::date;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.start_pausa_alumno(p_alumno_id uuid, p_fecha_regreso date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pausa_plan_id uuid;
  v_pausa_precio numeric;
  v_today date := current_date;
  v_actor uuid := auth.uid();
BEGIN
  -- Autorización: admin, coach, super admin o el propio alumno
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  IF NOT (
    public.has_role(v_actor, 'admin'::app_role)
    OR public.has_role(v_actor, 'coach'::app_role)
    OR public.is_super_admin(v_actor)
    OR EXISTS (SELECT 1 FROM public.alumnos a WHERE a.id = p_alumno_id AND a.user_id = v_actor)
  ) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  IF p_fecha_regreso IS NULL OR p_fecha_regreso <= v_today THEN
    RAISE EXCEPTION 'Fecha de regreso inválida (debe ser futura)';
  END IF;
  IF (p_fecha_regreso - v_today) > 62 THEN
    RAISE EXCEPTION 'PAUSA_TOO_LONG: La pausa no puede durar más de 2 meses.';
  END IF;

  -- Plan de pausa activo
  SELECT id, COALESCE(precio, 0)
    INTO v_pausa_plan_id, v_pausa_precio
  FROM public.planes
  WHERE categoria = 'pausa' AND activo IS NOT FALSE
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_pausa_plan_id IS NULL THEN
    RAISE EXCEPTION 'No hay plan de categoría "pausa" configurado.';
  END IF;

  -- Cancelar todas las suscripciones vigentes (incluye estado=''pausa'' legacy)
  -- Mantenemos fecha_fin original para preservar acceso restante donde aplique.
  UPDATE public.suscripciones
  SET cancelada_at = now(),
      estado = CASE
        WHEN estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa')
          THEN 'cancelada'
        ELSE estado
      END
  WHERE alumno_id = p_alumno_id
    AND cancelada_at IS NULL
    AND estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa');

  -- Insertar la pausa (los triggers existentes validan duplicados de pausa)
  INSERT INTO public.suscripciones (
    alumno_id, plan_id, estado, fecha_inicio, fecha_fin,
    mp_status, metodo_pago, origen_registro, precio_base, precio_final
  ) VALUES (
    p_alumno_id, v_pausa_plan_id, 'activa', v_today, p_fecha_regreso,
    'manual', 'efectivo', 'cargado_admin', v_pausa_precio, v_pausa_precio
  );

  RETURN jsonb_build_object('ok', true, 'fecha_regreso', p_fecha_regreso);
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_subs_on_alumno_inactivo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.estado = 'inactivo' AND (OLD.estado IS DISTINCT FROM 'inactivo') THEN
    UPDATE public.suscripciones
       SET estado = 'cancelada',
           cancelada_at = COALESCE(cancelada_at, now()),
           cancelada_motivo = COALESCE(cancelada_motivo, 'baja_alumno_auto'),
           auto_renovacion = false,
           auto_cobro_activo = false,
           updated_at = now()
     WHERE alumno_id = NEW.id
       AND estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa');
  END IF;
  RETURN NEW;
END;
$function$;
