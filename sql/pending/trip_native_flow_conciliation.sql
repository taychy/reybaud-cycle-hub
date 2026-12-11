-- Opción B · Conciliación de San Luis enero (Full y Mini). SOLO LECTURA. Ejecutar ANTES y DESPUÉS de activar y comparar: deben ser idénticas.
-- No muestra nombres ni correos: solo el inicio del identificador de cada reserva.
SELECT left(r.id::text,8) AS reserva,
       CASE WHEN r.event_id='408a8eb8-fb62-4a50-ad6d-040bd5716797' THEN 'Full' ELSE 'Mini' END AS viaje,
       r.reservation_status AS estado, r.payment_status AS pago, r.amount_total::bigint AS total, r.amount_paid::bigint AS pagado, r.balance_due::bigint AS saldo,
       r.cancelled_at IS NOT NULL AS cancelada, r.alumno_id IS NOT NULL AS con_ficha, r.external_participant_id IS NOT NULL AS externo,
       r.package_id, r.payment_plan_id, md5(coalesce(r.terminos_snapshot::text,'')) AS condiciones, r.terminos_version_aceptada AS version_condiciones,
       (SELECT string_agg(i.installment_number||':'||i.status||':'||i.paid_amount::bigint||'/'||i.amount::bigint||'@'||i.due_date,' ' ORDER BY i.installment_number) FROM reservation_installments i WHERE i.reservation_id=r.id) AS cuotas,
       (SELECT count(*)||' pagos · '||coalesce(sum(p.amount) FILTER (WHERE p.status='validado' AND p.anulado_at IS NULL),0)::bigint||' validados · '||count(*) FILTER (WHERE p.status<>'validado')||' sin validar' FROM reservation_payments p WHERE p.reservation_id=r.id) AS pagos,
       (SELECT count(*) FROM facturacion_cola f JOIN reservation_payments p ON p.id=f.referencia_id WHERE p.reservation_id=r.id) AS facturacion,
       (SELECT count(*) FROM reservation_addons a WHERE a.reservation_id=r.id) AS extras,
       (SELECT (b.expires_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::text FROM trip_assisted_reservations l JOIN trip_assisted_bookings b ON b.id=l.booking_id WHERE l.reservation_id=r.id) AS vigencia_art
  FROM event_reservations r
 WHERE r.event_id IN ('408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94')
 ORDER BY r.created_at;

-- Totales de control (un renglón).
SELECT (SELECT count(*) FROM trip_assisted_receipts) AS constancias, (SELECT coalesce(sum(amount),0)::bigint FROM trip_assisted_receipts) AS constancias_importe,
       (SELECT count(*) FROM trip_assisted_receipts x WHERE NOT EXISTS (SELECT 1 FROM trip_assisted_receipt_allocations a WHERE a.receipt_id=x.id)) AS constancias_sin_imputar,
       (SELECT count(*) FROM trip_assisted_bookings) AS solicitudes, (SELECT count(*) FROM trip_capacity_holds) AS retenciones,
       (SELECT count(*) FROM training_camp_credit_conciliations WHERE status<>'ejecutada') AS creditos_pendientes;
