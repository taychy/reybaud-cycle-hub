-- Opción B · Configuración a aplicar SOLO después de la aprobación de Scarlett. NO se ejecuta sola. No toca reservas, cuotas ni condiciones ya aceptadas.

-- 1) Recordatorios de cuotas de enero iguales a octubre (hoy vacíos: ya se comportan igual por defecto; esto solo lo deja explícito para reservas nuevas).
UPDATE public.event_package_payment_plan_installments i
   SET reminders_config = CASE WHEN i.numero = p.cantidad_cuotas THEN '[-14,-7,-2,0,3,7]'::jsonb ELSE '[-7,-2,0,3,7]'::jsonb END
  FROM public.event_package_payment_plans p JOIN public.event_packages k ON k.id = p.package_id
 WHERE p.id = i.plan_id AND k.event_id IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94') AND i.reminders_config = '[]'::jsonb;

-- 2) Condiciones v3 para reservas NUEVAS (la v2 queda archivada en el historial del propio viaje). PENDIENTE: texto aprobado.
--    Reemplazar <PÁRRAFO APROBADO> por el texto final; el propuesto está en docs/san-luis-opcion-b-cierre-20261211.md.
--    Sin probar todavía en el borrador: probar ahí antes de aplicarlo.
DO $$
DECLARE evs uuid[] := ARRAY['408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94']::uuid[];
        old_p text := 'La reserva identifica cada participante y retiene sus plazas por 48 horas, pendiente de seña. Administración valida identidad, autorización y distribución del alojamiento antes de habilitar instrucciones reales de transferencia de Eventos y Viajes. El efectivo se acredita solo por administración con constancia. No hay cobro automático ni confirmación por adjuntar un comprobante. Una reserva sin pagos acreditados puede caducar al vencer su vigencia. No transferir después del vencimiento sin consultar primero.';
        new_p text := '<PÁRRAFO APROBADO>';
        new_v text := 'san-luis-eventos-viajes-v3'; n integer;
BEGIN
  IF new_p LIKE '<%' THEN RAISE EXCEPTION 'Falta el texto aprobado'; END IF;
  UPDATE public.events SET metadata = jsonb_set(metadata, '{assisted_sale,terms}',
      (metadata->'assisted_sale'->'terms')
      || jsonb_build_object('version', new_v, 'text', replace(metadata->'assisted_sale'->'terms'->>'text', old_p, new_p),
           'history', coalesce(metadata->'assisted_sale'->'terms'->'history','[]'::jsonb) || jsonb_build_array(jsonb_build_object('version', metadata->'assisted_sale'->'terms'->>'version', 'text', metadata->'assisted_sale'->'terms'->>'text', 'archived_at', now()))))
   WHERE id = ANY(evs) AND metadata->'assisted_sale'->'terms'->>'version' = 'san-luis-asistida-20261129-v2' AND position(old_p IN metadata->'assisted_sale'->'terms'->>'text') > 0;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 2 THEN RAISE EXCEPTION 'Se esperaban 2 viajes actualizados y fueron %', n; END IF;
END $$;
