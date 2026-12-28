CREATE OR REPLACE FUNCTION public.deposito_pruebas_activas_nombres()
RETURNS TABLE (prueba_id uuid, nombre text, apellido text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL
     OR NOT (public.has_role(v_uid, 'deposito'::public.app_role)
             OR public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT c.id, a.nombre::text, a.apellido::text
  FROM public.store_cambios c
  JOIN public.alumnos a ON a.id = c.alumno_id
  WHERE c.tipo = 'prueba'
    AND COALESCE(c.prueba_resultado, 'pendiente') = 'pendiente'
    AND c.cerrado_at IS NULL
    AND c.prueba_cierre_at IS NULL
    AND c.estado::text NOT IN ('entregado', 'cancelado', 'rechazado');
END;
$$;

COMMENT ON FUNCTION public.deposito_pruebas_activas_nombres() IS
  'Solo lectura para etiquetas de Depósito: id de cada prueba activa y nombre/apellido asociados. Exige rol deposito o admin; no expone otros datos del alumno.';

REVOKE ALL ON FUNCTION public.deposito_pruebas_activas_nombres() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deposito_pruebas_activas_nombres() TO authenticated, service_role;