interface CheckoutClient {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>;
}

/** Must run before resolving payment credentials or making any provider request. */
export async function validateSubscriptionPayment(client: CheckoutClient, input: {
  subId: string; alumnoId: string; planId: string; expectedAmount: unknown;
}): Promise<{ ok: true; amount: number } | { ok: false; error: string }> {
  const amount = input.expectedAmount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    return { ok: false, error: "Confirmá el importe de la mensualidad desde el checkout actualizado antes de pagar." };
  }
  const { data, error } = await client.rpc("validate_subscription_checkout_payment", {
    p_sub_id: input.subId, p_alumno_id: input.alumnoId, p_plan_id: input.planId, p_expected_amount: amount,
  });
  if (error || data?.ok !== true || data?.paid === true || Number(data.precio_final) !== amount || amount <= 0) {
    return { ok: false, error: data?.error || "No se pudo validar la tarifa del período. No se inició ningún cobro." };
  }
  return { ok: true, amount };
}

/** Ownership is validated with the authenticated provider session, never typed IDs alone. */
export async function authorizeSubscriptionPayer(client: any, req: Request, alumnoId: string): Promise<boolean> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) return false;
  const { data: alumno, error: ownerError } = await client.from("alumnos").select("user_id,email").eq("id", alumnoId).maybeSingle();
  if (ownerError || !alumno) return false;
  return alumno.user_id === data.user.id || (!!data.user.email && String(alumno.email).toLowerCase() === String(data.user.email).toLowerCase());
}
