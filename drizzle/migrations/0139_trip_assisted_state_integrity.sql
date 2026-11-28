DO $patch$ DECLARE def text; BEGIN
 def:=pg_get_functiondef('public._trip_assisted_reservation_row(public.event_reservations,public.event_reservations,text)'::regprocedure);
 def:=replace(def,'(n.event_id,n.package_id,n.alumno_id,','(n.created_by,n.event_id,n.package_id,n.alumno_id,');
 def:=replace(def,'(o.event_id,o.package_id,o.alumno_id,','(o.created_by,o.event_id,o.package_id,o.alumno_id,');
 def:=replace(def,' IF n.amount_paid IS DISTINCT FROM paid',E' IF n.estado IS DISTINCT FROM n.reservation_status OR n.payment_status IS DISTINCT FROM (CASE WHEN paid<=0 THEN ''no_informado'' WHEN paid>=n.amount_total THEN ''pago_validado'' ELSE ''parcial'' END) THEN RAISE EXCEPTION ''Estado debe reflejar reserva y dinero acreditado''; END IF;\n IF n.amount_paid IS DISTINCT FROM paid');
 EXECUTE def;
END $patch$;