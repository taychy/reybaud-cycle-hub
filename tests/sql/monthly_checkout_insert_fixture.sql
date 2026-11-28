CREATE OR REPLACE FUNCTION public.aplicar_tarifa_vigente_suscripcion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  h record; v_obj numeric; v_otro numeric; v_old_base numeric; v_old_final numeric; d record;
BEGIN
  IF NEW.plan_id IS NULL OR NEW.fecha_inicio IS NULL OR NEW.precio_base IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO h FROM public.precio_historial
   WHERE plan_id = NEW.plan_id AND programado
     AND NEW.fecha_inicio >= fecha_vigencia - 62
   ORDER BY abs(NEW.fecha_inicio - fecha_vigencia) LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_obj  := CASE WHEN NEW.fecha_inicio >= h.fecha_vigencia THEN h.precio_nuevo ELSE h.precio_anterior END;
  v_otro := CASE WHEN NEW.fecha_inicio >= h.fecha_vigencia THEN h.precio_anterior ELSE h.precio_nuevo END;
  IF abs(NEW.precio_base - v_otro) > 0.01 THEN RETURN NEW; END IF;

  v_old_base := NEW.precio_base; v_old_final := NEW.precio_final;
  NEW.precio_base := v_obj;
  IF NEW.descuento_id IS NOT NULL THEN
    SELECT tipo, valor INTO d FROM public.descuentos WHERE id = NEW.descuento_id;
    IF d.tipo = 'fijo' THEN NEW.precio_final := GREATEST(0, v_obj - d.valor);
    ELSIF d.valor IS NOT NULL THEN NEW.precio_final := round(v_obj * (1 - d.valor / 100.0)); END IF;
  ELSIF NEW.precio_final IS NULL OR abs(NEW.precio_final - v_old_base) <= 0.01 THEN
    NEW.precio_final := v_obj;
  ELSIF NEW.precio_excepcion_tipo = 'porcentaje' AND NEW.precio_excepcion_valor IS NOT NULL THEN
    NEW.precio_final := round(v_obj * (1 - NEW.precio_excepcion_valor / 100.0));
  END IF;  -- otros importes manuales se conservan tal cual

  INSERT INTO public.audit_log (user_id, user_role, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'system', 'tarifa_por_fecha_servicio', 'suscripciones', NEW.id::text,
    jsonb_build_object('plan_id', NEW.plan_id, 'fecha_inicio', NEW.fecha_inicio,
      'fecha_vigencia', h.fecha_vigencia, 'precio_base_recibido', v_old_base,
      'precio_final_recibido', v_old_final, 'precio_base', NEW.precio_base, 'precio_final', NEW.precio_final));
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_a_tarifa_vigente_suscripcion ON public.suscripciones;
CREATE TRIGGER trg_a_tarifa_vigente_suscripcion BEFORE INSERT ON public.suscripciones
  FOR EACH ROW EXECUTE FUNCTION public.aplicar_tarifa_vigente_suscripcion();


INSERT INTO suscripciones(id,alumno_id,plan_id,fecha_inicio,fecha_fin,precio_base,precio_final) VALUES
 ('40000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','2026-12-01','2026-12-31',68775,68775),
 ('40000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',68775,68775);
DO $$ BEGIN
 ASSERT (SELECT precio_final=73500 FROM suscripciones WHERE id='40000000-0000-4000-8000-000000000009'),'alta nueva diciembre';
 ASSERT (SELECT precio_final=68775 FROM suscripciones WHERE id='40000000-0000-4000-8000-000000000010'),'alta noviembre intacta';
END $$;
