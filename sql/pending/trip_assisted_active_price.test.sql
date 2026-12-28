-- Prueba aislada con datos ficticios; siempre termina en ROLLBACK. Requiere un rol con permiso de ejecución sobre las funciones
-- (el acceso de solo lectura del entorno no lo tiene: ahí se verificó por la API pública sin crear reservas).
BEGIN;
DO $t$
DECLARE o jsonb; r jsonb; v text; n int:=0; bid uuid:=gen_random_uuid(); bid2 uuid:=gen_random_uuid(); sec text:=repeat('ab',32);
 mini uuid:='5380df24-6bbf-4d25-81cd-a1ab2b41bd94'; fullc uuid:='408a8eb8-fb62-4a50-ad6d-040bd5716797';
 att jsonb:='[{"firstName":"Ana","lastName":"Ficticia","email":"ana.ficticia@example.test"}]'; req record; before_req text; amts numeric[]; rec record;
BEGIN
 -- 1. Los 8 importes vigentes y su etapa
 FOR rec IN SELECT * FROM (VALUES
  (fullc,'f6f4bc69-e7cb-42b6-9d6e-063104bf215a'::uuid,2145000),(fullc,'02ce40fb-9c74-4a97-a820-d1978db5cd26',2728000),(fullc,'19dc0e38-62f5-45cf-9bdb-7960e6d78c73',2145000),(fullc,'2d4ac361-9f03-4504-8811-87c7c326ac5a',1562000),
  (mini,'4f79eb11-a90b-4deb-9786-eadf8474bc8c',1177000),(mini,'4f36e4ea-0684-4112-af4b-c64fb2cfd821',1474000),(mini,'35bd597d-5a8d-4e39-bf97-504976e71c90',1177000),(mini,'a2da8b8b-4b39-4a83-82b5-cbccfe1b51ee',913000)) x(ev,pk,amt) LOOP
  o:=public.get_trip_assisted_offer(rec.ev,rec.pk);
  IF o->>'ok'<>'true' OR (o->>'price')::numeric<>rec.amt OR o->>'stage_nombre' NOT LIKE 'Etapa 2%' OR o->>'stage_id' IS NULL OR length(o->>'offer_id')<>32 OR (o->>'price')::numeric<>(SELECT precio FROM public.get_package_active_price(rec.pk)) THEN RAISE EXCEPTION 'oferta % inesperada: %',rec.pk,o-'terms'; END IF;
  n:=n+1;
 END LOOP;
 RAISE NOTICE 'OK 1: % ofertas con el importe de la Etapa 2',n;
 o:=public.get_trip_assisted_offer(mini,'4f79eb11-a90b-4deb-9786-eadf8474bc8c'); v:=o->'terms'->>'version';
 -- 2. Oferta vista distinta de la vigente: exige reconfirmar y no crea nada
 BEGIN PERFORM public.submit_trip_assisted_booking(bid,sec,mini,'4f79eb11-a90b-4deb-9786-eadf8474bc8c',att,'ana.ficticia@example.test','1155550000',v||'@oferta:'||md5('vieja'),true); RAISE EXCEPTION 'debió exigir reconfirmación';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'El importe vigente cambió%' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_bookings WHERE id=bid) THEN RAISE EXCEPTION 'creó reserva sin reconfirmar'; END IF;
 RAISE NOTICE 'OK 2: oferta desactualizada exige reconfirmación';
 -- 3. Solicitud en revisión protegida: el alta pública no crea otra reserva y la solicitud queda intacta
 SELECT q.* INTO req FROM public.event_enrollment_requests q WHERE q.status='en_revision' AND q.event_id=mini;
 IF NOT FOUND OR req.estimated_unit_price<>1070000 THEN RAISE EXCEPTION 'solicitud protegida no encontrada'; END IF;
 before_req:=md5(to_jsonb(req)::text);
 BEGIN PERFORM public.submit_trip_assisted_booking(bid,sec,mini,'4f79eb11-a90b-4deb-9786-eadf8474bc8c',jsonb_build_array(jsonb_build_object('firstName','Otra','lastName','Persona','email','  '||upper(req.email)||' ')),'ana.ficticia@example.test','1155550000',v||'@oferta:'||(o->>'offer_id'),true); RAISE EXCEPTION 'debió bloquear la solicitud en revisión';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Para continuar con esta inscripción escribinos a la escuela%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.submit_trip_assisted_booking(bid,sec,fullc,'2d4ac361-9f03-4504-8811-87c7c326ac5a',att,req.email,'1155550000',v,true); RAISE EXCEPTION 'debió bloquear por contacto';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Para continuar con esta inscripción escribinos a la escuela%' AND SQLERRM NOT LIKE 'Las condiciones cambiaron%' THEN RAISE; END IF; END;
 IF before_req<>(SELECT md5(to_jsonb(q)::text) FROM public.event_enrollment_requests q WHERE q.id=req.id) OR EXISTS(SELECT 1 FROM public.trip_assisted_bookings WHERE id=bid) THEN RAISE EXCEPTION 'la solicitud protegida cambió o se creó una reserva'; END IF;
 RAISE NOTICE 'OK 3: solicitud en revisión protegida e intacta (1.070.000)';
 -- 4. Alta nueva: importe, saldo y plan 30/35/35 de la etapa vigente; versión legal sin el identificador
 r:=public.submit_trip_assisted_booking(bid,sec,mini,'4f79eb11-a90b-4deb-9786-eadf8474bc8c',att,'ana.ficticia@example.test','1155550000',v||'@oferta:'||(o->>'offer_id'),true);
 SELECT er.* INTO rec FROM public.event_reservations er JOIN public.trip_assisted_reservations l ON l.reservation_id=er.id WHERE l.booking_id=bid;
 SELECT array_agg(amount ORDER BY amount) INTO amts FROM public.reservation_installments WHERE reservation_id=rec.id;
 IF rec.amount_total<>1177000 OR rec.balance_due<>1177000 OR rec.price_snapshot<>1177000 OR rec.monto<>1177000 OR rec.terminos_version_aceptada<>v OR (rec.terminos_snapshot->>'price')::numeric<>1177000 OR rec.terminos_snapshot->'price_stage'->>'nombre' NOT LIKE 'Etapa 2%' OR amts<>ARRAY[353100,411950,411950]::numeric[] THEN RAISE EXCEPTION 'reserva inesperada: % % %',rec.amount_total,amts,rec.terminos_version_aceptada; END IF;
 RAISE NOTICE 'OK 4: reserva ficticia 1.177.000 con cuotas %',amts;
 -- 5. Reintento idempotente: se resuelve antes de validar la oferta
 r:=public.submit_trip_assisted_booking(bid,sec,mini,'4f79eb11-a90b-4deb-9786-eadf8474bc8c',att,'ana.ficticia@example.test','1155550000',v||'@oferta:'||(o->>'offer_id'),true);
 IF r->>'duplicate'<>'true' OR (SELECT count(*) FROM public.trip_assisted_reservations WHERE booking_id=bid)<>1 THEN RAISE EXCEPTION 'reintento no idempotente'; END IF;
 RAISE NOTICE 'OK 5: reintento idempotente';
 -- 6. Cliente anterior (versión legal sola): también cobra el importe vigente del servidor
 o:=public.get_trip_assisted_offer(fullc,'2d4ac361-9f03-4504-8811-87c7c326ac5a');
 r:=public.submit_trip_assisted_booking(bid2,sec,fullc,'2d4ac361-9f03-4504-8811-87c7c326ac5a','[{"firstName":"Beto","lastName":"Ficticio","email":"beto.ficticio@example.test"}]','beto.ficticio@example.test','1155550001',o->'terms'->>'version',true);
 IF (SELECT er.amount_total FROM public.event_reservations er JOIN public.trip_assisted_reservations l ON l.reservation_id=er.id WHERE l.booking_id=bid2)<>1562000 THEN RAISE EXCEPTION 'cliente anterior con importe inesperado'; END IF;
 RAISE NOTICE 'OK 6: cliente anterior cobra 1.562.000';
 -- 7. Alta por administración: misma fuente de precio
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE proname='admin_create_event_reservation' AND prosrc LIKE '%get_package_active_price%') THEN RAISE EXCEPTION 'alta admin sin etapa vigente'; END IF;
 RAISE NOTICE 'OK 7: alta por administración usa la etapa vigente';
 RAISE NOTICE 'TRIP_ASSISTED_ACTIVE_PRICE_SQL_OK';
END $t$;
ROLLBACK;
