import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveCuentaMP } from "../_shared/resolve-cuenta-mp.ts";
import { getReybaudFxRate } from "../_shared/fx-rates.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reuses the existing access rules: owner session, admin, reservation/participant link token, booking secret, recovery code or account-statement link. Fails closed. */
async function callerMayPay(req: Request, body: any, reservation: any, db: any): Promise<boolean> {
  try {
    const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (bearer && bearer.split(".").length === 3) {
      const { data: u } = await db.auth.getUser(bearer);
      const user = u?.user;
      if (user?.id) {
        const [{ data: isAdmin }, { data: isSuper }] = await Promise.all([
          db.rpc("has_role", { _user_id: user.id, _role: "admin" }),
          db.rpc("is_super_admin", { _user_id: user.id }),
        ]);
        if (isAdmin === true || isSuper === true) return true;
        if (reservation.alumno_id) {
          const { data: a } = await db.from("alumnos").select("user_id, email").eq("id", reservation.alumno_id).maybeSingle();
          if (a && (a.user_id === user.id || (a.email && user.email && String(a.email).toLowerCase() === String(user.email).toLowerCase()))) return true;
        }
      }
    }
    const token = typeof body?.access_token === "string" ? body.access_token : "";
    if (token.length >= 32) {
      if (reservation.access_token && reservation.access_token === token) return true;
      if (reservation.external_participant_id) {
        const { data: x } = await db.from("event_external_participants").select("access_token").eq("id", reservation.external_participant_id).maybeSingle();
        if (x?.access_token && x.access_token === token) return true;
      }
    }
    const secret = typeof body?.secret === "string" ? body.secret : "";
    if (/^[a-f0-9]{64}$/.test(secret)) {
      if (typeof body?.booking_id === "string" && UUID.test(body.booking_id)) {
        const { data: receipt, error } = await db.rpc("get_trip_assisted_booking", { p_booking_id: body.booking_id, p_secret: secret });
        if (!error && Array.isArray(receipt?.reservations) && receipt.reservations.some((x: any) => x?.id === reservation.id)) return true;
      } else {
        const { data: receipt, error } = await db.rpc("get_trip_participant_receipt", { p_reservation_id: reservation.id, p_secret: secret });
        if (!error && Array.isArray(receipt?.reservations) && receipt.reservations.some((x: any) => x?.id === reservation.id)) return true;
      }
    }
    const cc = typeof body?.cc_token === "string" ? body.cc_token : "";
    if (UUID.test(cc) && reservation.alumno_id) {
      const { data: statement, error } = await db.rpc("get_cuenta_publica", { p_token: cc });
      if (!error && (statement as any)?.valid === true) {
        const { data: t } = await db.from("cuenta_corriente_tokens").select("alumno_id").eq("token", cc).maybeSingle();
        if (t?.alumno_id && t.alumno_id === reservation.alumno_id) return true;
      }
    }
  } catch (e) {
    console.error("[create-event-mp-preference] auth", (e as Error).message);
  }
  return false;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json();
    const { reservation_id, amount: amountOverride, installment_number } = body;
    if (!reservation_id) return json({ error: "Falta reservation_id" }, 400);

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const { data: reservation, error: resErr } = await supabaseAdmin
      .from("event_reservations")
      .select("id, alumno_id, external_participant_id, access_token, event_id, amount_total, amount_paid, balance_due, price_snapshot, currency_snapshot, moneda, terminos_pendientes, reservation_status, cancelled_at")
      .eq("id", reservation_id)
      .single();
    if (resErr || !reservation) return json({ error: "Reserva no encontrada" }, 404);
    const { data: controlledTrip, error: poolError } = await supabaseAdmin.from("trip_capacity_events").select("event_id").eq("event_id", reservation.event_id).maybeSingle();
    if (poolError) return json({ error: "No se pudo verificar la habilitación del viaje. No se inició ningún cobro." }, 503);
    // Trips switched to the standard circuit (admin decision, audited) pay like any other trip.
    const { data: nativeFlow, error: nativeFlowError } = controlledTrip ? await supabaseAdmin.rpc("trip_native_flow_enabled", { p_event_id: reservation.event_id }) : { data: false, error: null };
    if (nativeFlowError) return json({ error: "No se pudo verificar la habilitación del viaje. No se inició ningún cobro." }, 503);
    if (controlledTrip && nativeFlow !== true) return json({ error: "Cobro cerrado: faltan datos acreditados del seguro, ficha del prestador y verificación integral de seña y cuenta corriente.", code: "controlled_trip_payment_closed" }, 409);
    // Controlled trips: only the reservation's own participant (session, private link or booking secret) or admin may start a charge.
    if (controlledTrip && !(await callerMayPay(req, body, reservation, supabaseAdmin))) {
      return json({ error: "No pudimos verificar tu acceso a esta reserva. Ingresá con tu cuenta o abrí tu enlace privado. No se inició ningún cobro.", code: "payment_not_authorized" }, 403);
    }
    if (controlledTrip && ((reservation as any).cancelled_at || ["cancelada", "rechazada", "expirada"].includes(String((reservation as any).reservation_status)))) {
      return json({ error: "Esta reserva está cancelada. No se inició ningún cobro.", code: "reservation_cancelled" }, 409);
    }
    // Mercado Pago stays closed on controlled trips until it is enabled separately; unknown fails closed.
    if (controlledTrip) {
      const { data: mpOpen, error: mpOpenError } = await supabaseAdmin.rpc("trip_native_mp_enabled", { p_event_id: reservation.event_id });
      if (mpOpenError || mpOpen !== true) return json({ error: "Mercado Pago todavía no está habilitado para este viaje. Podés pagar por transferencia e informar el pago.", code: "trip_mp_closed" }, 409);
    }
    if ((reservation as any).terminos_pendientes) {
      return json({ error: "Antes de pagar tenés que aceptar las condiciones del viaje.", code: "terms_pending" }, 409);
    }

    // Transferencia de cupo: tras la primera seña, bloquear pagos hasta que Administración defina el acuerdo.
    const { data: blocked } = await supabaseAdmin.rpc("reservation_transfer_payment_blocked", { p_reservation_id: reservation_id });
    if (blocked === true) {
      return json({ error: "Administración debe definir la modalidad de pago antes de continuar.", code: "transfer_agreement_pending" }, 409);
    }

    const { data: event, error: evErr } = await supabaseAdmin
      .from("events")
      .select("id, title, price, currency, type")
      .eq("id", reservation.event_id)
      .single();
    if (evErr || !event) return json({ error: "Evento no encontrado" }, 404);

    const eventCurrency = String(reservation.currency_snapshot || reservation.moneda || event.currency || "ARS").toUpperCase();
    let balance = Number(reservation.balance_due ?? reservation.amount_total ?? event.price ?? 0);
    // Saldo efectivo: descuenta pagos directos confirmados entre participantes (transferencia de cupo).
    const { data: eff } = await supabaseAdmin.rpc("reservation_effective_payment_summary", { p_reservation_id: reservation_id });
    if (eff && (eff as any).effective_balance != null) {
      balance = Math.min(balance, Number((eff as any).effective_balance));
      if (balance <= 0) return json({ error: "No hay saldo pendiente para este evento" }, 400);
    }
    let eventAmount = Number(amountOverride ?? balance);
    let installmentLabel: string | null = null;

    if (installment_number != null) {
      const { data: inst } = await supabaseAdmin
        .from("reservation_installments")
        .select("installment_number, label, amount, balance_due, status")
        .eq("reservation_id", reservation_id)
        .eq("installment_number", installment_number)
        .maybeSingle();
      if (!inst) return json({ error: `Cuota ${installment_number} no encontrada para esta reserva` }, 404);
      const instPending = Number(inst.balance_due ?? inst.amount ?? 0);
      if (instPending <= 0) return json({ error: `La cuota ${installment_number} ya está saldada` }, 400);
      eventAmount = Math.min(eventAmount || instPending, instPending);
      installmentLabel = inst.label || `Cuota ${installment_number}`;
    }

    if (!eventAmount || eventAmount <= 0) return json({ error: "No hay saldo pendiente para este evento" }, 400);
    if (balance > 0 && eventAmount > balance) eventAmount = balance;

    let fxRate = 1;
    try {
      // Obligación en la moneda del evento cobrada en ARS => VENTA Reybaud.
      fxRate = await getReybaudFxRate(supabaseAdmin, eventCurrency, "sell");
    } catch (e) {
      console.error("[create-event-mp-preference] FX", e);
      return json({ error: "No pudimos obtener la cotización vigente para cobrar en pesos." }, 503);
    }
    const amountArs = Math.round(eventAmount * fxRate * 100) / 100;

    let payerName: string | undefined;
    let payerEmail: string | undefined;
    if (reservation.alumno_id) {
      const { data: alumno } = await supabaseAdmin
        .from("alumnos").select("nombre, apellido, email").eq("id", reservation.alumno_id).single();
      if (alumno) {
        payerName = [alumno.nombre, alumno.apellido].filter(Boolean).join(" ").trim() || alumno.nombre;
        payerEmail = alumno.email;
      }
    }

    const isTripLike = String((event as any).type || "").toLowerCase() === "camp";
    const cuenta = await resolveCuentaMP(supabaseAdmin, { unidad_negocio: isTripLike ? "viaje_camp" : "evento" });
    if (!cuenta.access_token) return json({ error: "Mercado Pago no está configurado" }, 500);

    const concepto = installment_number != null
      ? `cuota_${installment_number}`
      : (await (async () => {
          const { data: calc } = await supabaseAdmin.rpc("importe_a_pagar_ahora", { _reservation_id: reservation_id });
          return calc?.concepto || "saldo";
        })());

    const intentAmount = Number(amountArs.toFixed(2));
    const { data: insertedIntent, error: insertIntentErr } = await supabaseAdmin
      .from("reservation_payment_intents")
      .insert({
        reservation_id,
        concepto,
        installment_number: installment_number ?? null,
        amount: intentAmount,
        currency: "ARS",
        status: "pendiente",
        actor_type: "edge_function",
      })
      .select("id")
      .maybeSingle();

    let intentId = insertedIntent?.id as string | undefined;
    if (insertIntentErr && (insertIntentErr as any).code === "23505") {
      const { data: existing } = await supabaseAdmin
        .from("reservation_payment_intents")
        .select("id, init_point, preference_id")
        .eq("reservation_id", reservation_id)
        .eq("concepto", concepto)
        .eq("amount", intentAmount)
        .eq("status", "pendiente")
        .maybeSingle();
      if (existing?.init_point) {
        return json({
          init_point: existing.init_point,
          preference_id: existing.preference_id,
          amount: eventAmount,
          currency: eventCurrency,
          amount_ars: amountArs,
          fx_rate: fxRate,
          reused: true,
        });
      }
      intentId = existing?.id;
    } else if (insertIntentErr) {
      console.error("[create-event-mp-preference] intent", insertIntentErr);
      return json({ error: "No pudimos iniciar el pago" }, 500);
    }

    const origin = req.headers.get("origin") || "https://reybaud-app.com";
    const preferenceBody: Record<string, unknown> = {
      items: [{
        title: installmentLabel
          ? `${event.title || "Evento Ciclismo Reybaud"} — ${installmentLabel}`
          : (event.title || "Evento Ciclismo Reybaud"),
        quantity: 1,
        unit_price: amountArs,
        currency_id: "ARS",
      }],
      payer: payerEmail ? { name: payerName, email: payerEmail } : undefined,
      back_urls: {
        success: `${origin}/pago-resultado?status=approved&kind=event&reservation=${reservation_id}`,
        failure: `${origin}/pago-resultado?status=failure&kind=event&reservation=${reservation_id}`,
        pending: `${origin}/pago-resultado?status=pending&kind=event&reservation=${reservation_id}`,
      },
      auto_return: "approved",
      external_reference: installment_number != null
        ? `event:${reservation_id}:inst:${installment_number}`
        : `event:${reservation_id}`,
      metadata: {
        payment_type: "event_ars",
        reservation_id,
        event_currency: eventCurrency,
        event_amount: Number(eventAmount.toFixed(6)),
        payment_currency: "ARS",
        fx_rate_ars_per_event: fxRate,
        fx_side: "sell",
        installment_number: installment_number ?? null,
      },
      notification_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/event-ars-mp-webhook${cuenta.cuenta_id ? `?cuenta_id=${cuenta.cuenta_id}` : ""}`,
      statement_descriptor: "CICLISMO REYBAUD",
    };

    const mpResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cuenta.access_token}` },
      body: JSON.stringify(preferenceBody),
    });
    const mpData = await mpResponse.json();
    if (!mpResponse.ok) {
      console.error("MP error (event):", JSON.stringify(mpData));
      return json({ error: "Error al crear preferencia de pago", detail: mpData }, 500);
    }

    if (intentId) {
      await supabaseAdmin.from("reservation_payment_intents")
        .update({ preference_id: mpData.id, init_point: mpData.init_point })
        .eq("id", intentId);
    }

    await supabaseAdmin.from("audit_log").insert({
      action: "reserva.mp.preference.creada",
      entity_type: "reservation_payment_intent",
      entity_id: intentId || null,
      user_role: "edge_function",
      details: {
        reservation_id,
        preference_id: mpData.id,
        event_amount: eventAmount,
        event_currency: eventCurrency,
        amount_ars: amountArs,
        fx_rate: fxRate,
        concepto,
      },
    });

    return json({
      init_point: mpData.init_point,
      sandbox_init_point: mpData.sandbox_init_point,
      preference_id: mpData.id,
      amount: eventAmount,
      currency: eventCurrency,
      amount_ars: amountArs,
      fx_rate: fxRate,
    });
  } catch (err) {
    console.error("create-event-mp-preference error:", err);
    return json({ error: "Error interno del servidor" }, 500);
  }
});