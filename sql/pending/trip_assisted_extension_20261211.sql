-- Protección transitoria (NO aplicada): prórroga auditada de las 3 reservas reales pendientes de seña de San Luis enero
-- que vencen 11/12 16:36, 11/12 17:34 y 12/12 17:31 (ART). Mismo mecanismo ya usado el 09/12/2026 (acción
-- 'prorroga_administrativa' en el historial de la reserva). Aplicar SOLO con autorización expresa de Scarlett, desde el
-- proyecto principal, ANTES de las 16:36 ART del 11/12. Una sola sentencia; se puede repetir sin efecto.
-- Solo mueve la fecha de vigencia y deja constancia. No toca reservas, pagos, cuotas, cupo, condiciones ni canceladas:
-- si alguna de las tres ya figura cancelada, queda afuera y no se reactiva. Fecha finita (no "sin vencimiento") porque la
-- app publicada todavía no sabe mostrar reservas sin fecha; al encender el circuito nuevo pasan a no vencer.
-- Reversa: volver a poner previous_expires_at (queda guardado en el historial) con otra entrada de historial.
WITH target AS (
  SELECT b.id, b.expires_at AS prev, TIMESTAMPTZ '2026-12-31 23:59:00-03' AS new_exp
    FROM public.trip_assisted_bookings b
   WHERE b.id IN ('c4658c86-2a81-4d4b-b84c-d5e8b06878a5','df0844d7-d94d-4101-8124-e582c262bd34','b68c1a34-bf1b-4081-a466-c71de30ddf80')
     AND b.expires_at < TIMESTAMPTZ '2026-12-31 23:59:00-03'
     AND EXISTS (SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id = l.reservation_id WHERE l.booking_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id = l.reservation_id
                      WHERE l.booking_id = b.id AND (r.cancelled_at IS NOT NULL OR r.reservation_status IN ('cancelada','rechazada')))
), upd AS (
  UPDATE public.trip_assisted_bookings b SET expires_at = t.new_exp FROM target t WHERE b.id = t.id RETURNING b.id, t.prev, t.new_exp
)
INSERT INTO public.trip_assisted_history (booking_id, actor, action, details)
SELECT id, NULL, 'prorroga_administrativa', jsonb_build_object(
         'authority', 'Decisión de Scarlett del 11/12/2026: reservas de Full/Mini sin vencimiento automático, como octubre',
         'reason', 'Prórroga transitoria hasta habilitar el circuito de Eventos y Viajes sin vencimiento',
         'previous_expires_at', prev, 'new_expires_at', new_exp,
         'sin_pago', true, 'sin_cambio_de_cuotas', true, 'sin_cambio_de_cupo', true)
  FROM upd;
