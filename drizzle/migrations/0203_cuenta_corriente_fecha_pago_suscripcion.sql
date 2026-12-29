-- Cuenta corriente: fecha del pago de cuota (rama pago_suscripcion / suscripciones).
-- Solo recrea la vista; nunca usa la fecha de edición. Sin DML en tablas de negocio.
DO $mig$
DECLARE
  v_def text;
  v_old text[];
  v_new text[];
  v_sp text := current_setting('search_path');
  v_before text;
  v_after text;
  i int;
BEGIN
  PERFORM set_config('search_path', 'public', true);
  v_def := pg_get_viewdef('public.vw_cuenta_corriente_movimientos'::regclass, true);
  v_old := ARRAY[$o0$COALESCE(
        CASE
            WHEN s.origen_registro = ANY (ARRAY['automatico'::text, 'cargado_admin'::text]) THEN s.fecha_inicio
            ELSE NULL::date
        END, s.updated_at::date) AS fecha,$o0$,
$o1$'notas', s.notas, 'fecha_pago', s.fecha_inicio) AS referencia_extra$o1$,
$o2$            ELSE ''::text
        END AS concepto,
    'suscripciones'::text AS fuente_tabla,
    s.id AS fuente_id,
    0::numeric AS debe,$o2$,
$o3$     LEFT JOIN planes p ON p.id = s.plan_id
  WHERE s.cancelada_at IS NULL AND (s.estado = ANY (ARRAY['activa'::text, 'pendiente_verificacion'::text, 'vencida'::text, 'finalizada'::text, 'conciliado'::text])) AND is_subscription_paid($o3$];
  v_new := ARRAY[$n0$fp.fecha AS fecha,$n0$,
$n1$'notas', s.notas, 'fecha_pago',
        CASE
            WHEN fp.origen = 'registro'::text THEN NULL::date
            ELSE fp.fecha
        END, 'fecha_origen', fp.origen, 'fecha_registro',
        CASE
            WHEN fp.origen = 'registro'::text THEN fp.fecha
            ELSE NULL::date
        END) AS referencia_extra$n1$,
$n2$            ELSE ''::text
        END ||
        CASE
            WHEN fp.origen = 'registro'::text THEN ' · fecha de registro'::text
            ELSE ''::text
        END AS concepto,
    'suscripciones'::text AS fuente_tabla,
    s.id AS fuente_id,
    0::numeric AS debe,$n2$,
$n3$     LEFT JOIN planes p ON p.id = s.plan_id
     CROSS JOIN LATERAL ( SELECT (s.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS reg,
            COALESCE(s.precio_final, s.precio_base, p.precio, 0::numeric) AS imp,
            COALESCE(p.moneda, 'ARS'::text) AS mon) fb
     CROSS JOIN LATERAL ( SELECT COALESCE(
                CASE
                    WHEN s.origen_registro = ANY (ARRAY['automatico'::text, 'cargado_admin'::text]) THEN jsonb_build_object('f', s.fecha_inicio, 'o', 'fecha_inicio')
                    ELSE NULL::jsonb
                END,
                ( SELECT
                        CASE
                            WHEN count(*) = 1 THEN jsonb_build_object('f', min((m.fecha_movimiento AT TIME ZONE 'America/Argentina/Buenos_Aires')::date), 'o', 'mp_aprobado')
                            ELSE NULL::jsonb
                        END
                   FROM mp_account_movements m
                  WHERE s.mp_payment_id IS NOT NULL AND m.mp_payment_id = s.mp_payment_id AND m.status = 'approved'::text AND m.alumno_id = s.alumno_id AND m.amount = fb.imp AND COALESCE(m.currency, 'ARS'::text) = fb.mon),
                CASE
                    WHEN s.pago_confirmado_at IS NOT NULL THEN jsonb_build_object('f', (s.pago_confirmado_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date, 'o', 'pago_confirmado')
                    ELSE NULL::jsonb
                END,
                ( SELECT
                        CASE
                            WHEN count(*) = 1 AND min(ca.fecha) IS NOT NULL THEN jsonb_build_object('f', min(ca.fecha), 'o', 'credito_aplicado')
                            ELSE NULL::jsonb
                        END
                   FROM cuenta_ajustes ca
                  WHERE ca.tipo = 'credito'::text AND ca.aplicado_a_fuente_tabla = 'suscripciones'::text AND ca.aplicado_a_fuente_id = s.id AND ca.alumno_id = s.alumno_id AND ca.monto = fb.imp AND COALESCE(ca.moneda, 'ARS'::text) = fb.mon),
                ( SELECT
                        CASE
                            WHEN count(*) = 1 AND bool_and(m.description ~ 'CX-'::text AND m.suscripcion_id IS NULL AND m.gasto_id IS NULL AND m.reservation_payment_id IS NULL AND m.liquidacion_id IS NULL AND m.coach_id IS NULL AND NOT (EXISTS ( SELECT 1
                               FROM pagos_imputaciones pi
                              WHERE pi.pago_origen_id = m.id)) AND NOT (EXISTS ( SELECT 1
                               FROM devoluciones d
                              WHERE d.mp_movement_id = m.id)) AND NOT (EXISTS ( SELECT 1
                               FROM suscripciones sx
                              WHERE sx.mp_payment_id = m.mp_payment_id)) AND NOT (EXISTS ( SELECT 1
                               FROM reservation_payments rx
                              WHERE rx.mp_payment_id = m.mp_payment_id)) AND NOT (EXISTS ( SELECT 1
                               FROM suscripciones s2
                                 LEFT JOIN planes p2 ON p2.id = s2.plan_id
                              WHERE s2.alumno_id = s.alumno_id AND s2.id <> s.id AND s2.cancelada_at IS NULL AND COALESCE(s2.precio_final, s2.precio_base, p2.precio, 0::numeric) = fb.imp AND COALESCE(p2.moneda, 'ARS'::text) = fb.mon AND abs((s2.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - (m.fecha_movimiento AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) <= 1))) THEN jsonb_build_object('f', min((m.fecha_movimiento AT TIME ZONE 'America/Argentina/Buenos_Aires')::date), 'o', 'movimiento_externo')
                            ELSE NULL::jsonb
                        END
                   FROM mp_account_movements m
                  WHERE s.origen_registro = 'informado_alumno'::text AND s.metodo_pago = 'plataforma_externa'::text AND s.mp_payment_id IS NULL AND m.alumno_id = s.alumno_id AND m.status = 'approved'::text AND m.direccion = 'ingreso'::text AND m.amount = fb.imp AND COALESCE(m.currency, 'ARS'::text) = fb.mon AND abs((m.fecha_movimiento AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - fb.reg) <= 1),
                jsonb_build_object('f', fb.reg, 'o', 'registro')) AS j) fx
     CROSS JOIN LATERAL ( SELECT (fx.j ->> 'f'::text)::date AS fecha,
            fx.j ->> 'o'::text AS origen) fp
  WHERE s.cancelada_at IS NULL AND (s.estado = ANY (ARRAY['activa'::text, 'pendiente_verificacion'::text, 'vencida'::text, 'finalizada'::text, 'conciliado'::text])) AND is_subscription_paid($n3$];

  IF position('fp.origen' in v_def) > 0 THEN
    PERFORM set_config('search_path', v_sp, true);
    RAISE NOTICE 'vw_cuenta_corriente_movimientos ya corregida';
    RETURN;
  END IF;

  FOR i IN 1..array_length(v_old, 1) LOOP
    IF (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]) <> 1 THEN
      RAISE EXCEPTION 'Guarda %: la definición de la vista no es la esperada', i;
    END IF;
  END LOOP;

  SELECT md5(COALESCE(string_agg(md5(ROW(alumno_id, tipo, fuente_tabla, fuente_id, debe, haber, moneda, estado)::text), '' ORDER BY alumno_id, tipo, fuente_tabla, fuente_id, debe, haber, moneda, estado), '')) || ':' || count(*)
    INTO v_before FROM public.vw_cuenta_corriente_movimientos;

  FOR i IN 1..array_length(v_old, 1) LOOP
    v_def := replace(v_def, v_old[i], v_new[i]);
  END LOOP;
  IF position('updated_at' in split_part(split_part(v_def, 'fp.fecha AS fecha,', 2), 'UNION ALL', 1)) > 0 THEN
    RAISE EXCEPTION 'La rama corregida sigue usando la fecha de edición';
  END IF;

  EXECUTE 'CREATE OR REPLACE VIEW public.vw_cuenta_corriente_movimientos WITH (security_invoker = true) AS ' || v_def;

  SELECT md5(COALESCE(string_agg(md5(ROW(alumno_id, tipo, fuente_tabla, fuente_id, debe, haber, moneda, estado)::text), '' ORDER BY alumno_id, tipo, fuente_tabla, fuente_id, debe, haber, moneda, estado), '')) || ':' || count(*)
    INTO v_after FROM public.vw_cuenta_corriente_movimientos;
  IF v_before IS DISTINCT FROM v_after THEN
    RAISE EXCEPTION 'Cambiaron filas o importes de la cuenta corriente (% -> %)', v_before, v_after;
  END IF;
  IF EXISTS (SELECT 1 FROM public.vw_cuenta_corriente_movimientos WHERE fecha IS NULL AND tipo = 'pago_suscripcion' AND fuente_tabla = 'suscripciones') THEN
    RAISE EXCEPTION 'Quedó un pago de cuota sin fecha';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'public.vw_cuenta_corriente_movimientos'::regclass AND reloptions @> ARRAY['security_invoker=true']) THEN
    RAISE EXCEPTION 'La vista perdió security_invoker';
  END IF;
  PERFORM set_config('search_path', v_sp, true);
  RAISE NOTICE 'cuenta corriente sin cambios de filas ni importes: %', v_after;
END
$mig$;
