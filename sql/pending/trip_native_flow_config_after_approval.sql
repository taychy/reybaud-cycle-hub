-- Opción B · Configuración a aplicar SOLO después de la aprobación de Scarlett. NO se ejecuta sola. No toca reservas, cuotas ni condiciones ya aceptadas.
-- APLICADO el 11/12/2026 (aprobación de Scarlett, approved=true): condiciones v3 y recordatorios en ambos viajes. No volver a ejecutar.

-- 1) Recordatorios de cuotas de enero iguales a octubre (hoy vacíos: ya se comportan igual por defecto; esto solo lo deja explícito para reservas nuevas).
UPDATE public.event_package_payment_plan_installments i
   SET reminders_config = CASE WHEN i.numero = p.cantidad_cuotas THEN '[-14,-7,-2,0,3,7]'::jsonb ELSE '[-7,-2,0,3,7]'::jsonb END
  FROM public.event_package_payment_plans p JOIN public.event_packages k ON k.id = p.package_id
 WHERE p.id = i.plan_id AND k.event_id IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94') AND i.reminders_config = '[]'::jsonb;

-- 2) Condiciones v3 para reservas NUEVAS (la v2 queda archivada en el historial del propio viaje). PENDIENTE: aprobación del texto.
--    Solo cambia el párrafo de vigencia; el resto (seña 30/35/35, cupo, seguro, bajas, reprogramación, identidad) queda igual.
--    Las condiciones ya aceptadas y sus constancias no se tocan. Probado en el borrador con tests/trip-native-flow/terms_v3.py.
DO $$
DECLARE evs uuid[] := ARRAY['408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94']::uuid[];
        old_p text := 'La reserva identifica cada participante y retiene sus plazas por 48 horas, pendiente de seña. Administración valida identidad, autorización y distribución del alojamiento antes de habilitar instrucciones reales de transferencia de Eventos y Viajes. El efectivo se acredita solo por administración con constancia. No hay cobro automático ni confirmación por adjuntar un comprobante. Una reserva sin pagos acreditados puede caducar al vencer su vigencia. No transferir después del vencimiento sin consultar primero.';
        new_p text := 'La reserva identifica a cada participante y retiene sus plazas, pendiente de seña, sin vencimiento automático: solo se cancela a pedido de la persona o por decisión de Administración, que queda registrada. Al registrarla, con estas condiciones aceptadas y el cupo comprobado, quedan disponibles en el enlace privado de la reserva los medios de pago de Eventos y Viajes. Administración puede verificar en cualquier momento la identidad y la autorización declaradas y la distribución del alojamiento. El efectivo se acredita solo por administración con constancia. No hay cobro automático ni confirmación por informar un pago o adjuntar un comprobante: la reserva queda confirmada cuando Administración acredita el ingreso real de la seña. Las cuotas mantienen sus vencimientos; una cuota vencida queda como saldo adeudado y no cancela la reserva.';
        approved boolean := false; -- cambiar a true SOLO con la aprobación escrita de Scarlett sobre este texto exacto
        new_v text := 'san-luis-eventos-viajes-v3'; n integer;
BEGIN
  IF NOT approved THEN RAISE EXCEPTION 'Texto v3 pendiente de aprobación: no se aplica'; END IF;
  IF new_p ~* '48 ?h|caduc|vigencia' THEN RAISE EXCEPTION 'El texto nuevo no debe mencionar plazos de caducidad'; END IF;
  UPDATE public.events SET metadata = jsonb_set(metadata, '{assisted_sale,terms}',
      (metadata->'assisted_sale'->'terms')
      || jsonb_build_object('version', new_v, 'text', replace(metadata->'assisted_sale'->'terms'->>'text', old_p, new_p),
           'history', coalesce(metadata->'assisted_sale'->'terms'->'history','[]'::jsonb) || jsonb_build_array(jsonb_build_object('version', metadata->'assisted_sale'->'terms'->>'version', 'text', metadata->'assisted_sale'->'terms'->>'text', 'archived_at', now()))))
   WHERE id = ANY(evs) AND metadata->'assisted_sale'->'terms'->>'version' = 'san-luis-asistida-20261129-v2' AND position(old_p IN metadata->'assisted_sale'->'terms'->>'text') > 0;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 2 THEN RAISE EXCEPTION 'Se esperaban 2 viajes actualizados y fueron %', n; END IF;
END $$;
