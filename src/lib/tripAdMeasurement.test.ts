import { beforeEach, describe, expect, it, vi } from "vitest";
import { measurementHostAllowed, adEventId, attributionFromSearch, buildCapiEvent, capiGate, modalityParams, publicUrl, revocableEventIds, sanitizeAttribution, type AdConversionRow } from "./tripAdMeasurement";

const RES = "a0000000-0000-4000-8000-000000000001";
const FULL = "408a8eb8-fb62-4a50-ad6d-040bd5716797";
const row = (over: Partial<AdConversionRow> = {}): AdConversionRow => ({
  event_name: "purchase", meta_event_id: `purchase.${RES}`, event_id: FULL, modality: "full", value: 585000, currency: "ARS", consent: "granted",
  attribution: { utm_campaign: "sl27", fbp: "fb.1.1.2", ua: "Mozilla/5.0" }, occurred_at: "2026-12-22T03:00:00Z",
  public_url: "https://reybaud-app.com/san-luis-2027?camp=full", ...over,
});
const now = new Date("2026-12-22T04:00:00Z");

describe("atribución de campaña", () => {
  it("guarda solo UTM y campaña/anuncio, nunca datos personales ni parámetros privados", () => {
    expect(attributionFromSearch("?utm_source=ig&utm_campaign=sl27&ad_id=123&reserva=abc&email=a@b.com&utm_term=ana@mail.com&utm_content=+54 9 11 5555-4444"))
      .toEqual({ utm_source: "ig", utm_campaign: "sl27", ad_id: "123" });
    expect(attributionFromSearch("?camp=mini")).toBeNull();
    expect(sanitizeAttribution({ utm_source: "x".repeat(400) }).utm_source).toHaveLength(150);
    expect(sanitizeAttribution({ ua: "UA", fbp: "p" })).toEqual({});
  });
  it("la dirección informada no lleva el enlace privado", () => {
    expect(publicUrl(`https://reybaud-app.com/san-luis-2027?reserva=${RES}&camp=mini&utm_source=ig#${"a".repeat(64)}`))
      .toBe("https://reybaud-app.com/san-luis-2027?camp=mini&utm_source=ig");
    expect(publicUrl("https://reybaud-app.com/san-luis-2027")).toBe("https://reybaud-app.com/san-luis-2027");
  });
});

describe("sitios que miden", () => {
  it("solo el dominio público, con y sin www", () => {
    for (const h of ["reybaud-app.com", "www.reybaud-app.com", "WWW.Reybaud-App.com"]) expect(measurementHostAllowed(h)).toBe(true);
    for (const h of ["localhost", "127.0.0.1", "reybaud.lovable.app", "id-preview--6a1f3174-a013-459c-8bd9-30c01c52e32a.lovable.app", "preview--reybaud.lovable.app", "reybaud-app.com.evil.io", "x.reybaud-app.com", ""]) expect(measurementHostAllowed(h)).toBe(false);
  });
  it("la salida de servidor descarta registros originados fuera del dominio público", () => {
    expect(buildCapiEvent(row({ public_url: "http://localhost:8080/san-luis-2027?camp=full" }), now)).toBeNull();
    expect(buildCapiEvent(row({ public_url: "https://id-preview--x.lovable.app/san-luis-2027" }), now)).toBeNull();
    expect(buildCapiEvent(row({ public_url: "https://www.reybaud-app.com/san-luis-2027?camp=mini", modality: "mini", event_id: "5380df24-6bbf-4d25-81cd-a1ab2b41bd94" }), now)).not.toBeNull();
  });
});

describe("identidad de eventos", () => {
  it("es estable por reserva y distinta por hito y modalidad", () => {
    expect(adEventId("purchase", RES.toUpperCase())).toBe(`purchase.${RES}`);
    expect(adEventId("reserva", RES)).not.toBe(adEventId("purchase", RES));
    expect(() => adEventId("purchase", "ana@mail.com")).toThrow();
    expect(modalityParams("full", FULL).content_category).toBe("training_camp_full");
    expect(modalityParams("mini", FULL).content_name).toContain("Mini");
  });
});

describe("salida de servidor", () => {
  it("permanece cerrada sin interruptor, píxel y credencial", () => {
    expect(capiGate({}).open).toBe(false);
    expect(capiGate({ enabled: "true", pixelId: "862321973574316" }).reason).toBe("sin_credencial");
    expect(capiGate({ enabled: "false", pixelId: "1", token: "t" }).open).toBe(false);
    expect(capiGate({ enabled: "true", pixelId: "862321973574316", token: "t" }).reason).toBe("sin_fecha_encendido");
    expect(capiGate({ enabled: "true", pixelId: "862321973574316", token: "t", startAt: "2026-12-21T00:00:00Z" }, now).open).toBe(true);
  });
  it("arma la compra con valor, moneda e identificador, sin datos personales", () => {
    const e = buildCapiEvent(row(), now)!;
    expect(e).toMatchObject({ event_name: "Purchase", event_id: `purchase.${RES}`, action_source: "website", event_source_url: "https://reybaud-app.com/san-luis-2027?camp=full" });
    expect(e.custom_data).toMatchObject({ value: 585000, currency: "ARS", content_category: "training_camp_full" });
    expect(Object.keys(e.user_data).sort()).toEqual(["client_user_agent", "fbp"]);
    expect(JSON.stringify(e)).not.toMatch(/@|reserva=|utm_/);
  });
  it("no envía sin consentimiento, fuera de plazo, sin valor o sin navegador de origen", () => {
    expect(buildCapiEvent(row({ consent: "denied" }), now)).toBeNull();
    expect(buildCapiEvent(row({ consent: "unknown" }), now)).toBeNull();
    expect(buildCapiEvent(row({ occurred_at: "2026-12-01T00:00:00Z" }), now)).toBeNull();
    expect(buildCapiEvent(row({ value: 0 }), now)).toBeNull();
    expect(buildCapiEvent(row({ attribution: {} }), now)).toBeNull();
    expect(buildCapiEvent(row({ event_name: "reservation_created", value: null, currency: null, meta_event_id: `reserva.${RES}` }), now)).toMatchObject({ event_name: "CompleteRegistration" });
  });
});

describe("retiro del permiso", () => {
  it("solo viajan identificadores de hito válidos, sin repetir y nunca claves", () => {
    expect(revocableEventIds([`reserva.${RES}`, `reserva.${RES}`, `purchase.${RES}`, `checkout.${RES}`, "a".repeat(64), 5, null])).toEqual([`reserva.${RES}`, `purchase.${RES}`]);
    expect(revocableEventIds("x")).toEqual([]);
  });
  it("la salida de servidor descarta otros viajes, modalidad cruzada e históricos previos al encendido", () => {
    expect(buildCapiEvent(row({ event_id: RES }), now)).toBeNull();
    expect(buildCapiEvent(row({ modality: "mini" }), now)).toBeNull();
    expect(buildCapiEvent(row(), now, "2026-12-22T03:30:00Z")).toBeNull();
    expect(buildCapiEvent(row(), now, "2026-12-22T02:00:00Z")).not.toBeNull();
  });
});

describe("eventos del navegador", () => {
  const track = vi.fn();
  const rpc = vi.fn();
  let revoke: () => void = () => {};
  beforeEach(async () => {
    vi.resetModules(); track.mockReset(); rpc.mockReset(); localStorage.clear(); sessionStorage.clear();
    vi.doMock("./metaPixel", () => ({ measurementAllowed: () => localStorage.getItem("host") !== "preview", getMarketingConsent: () => localStorage.getItem("c"), trackMetaEvent: track, onMarketingConsentRevoked: (fn: () => void) => { revoke = fn; } }));
    vi.doMock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
  });
  const load = () => import("./tripAdTracking");
  const booking = { modality: "mini" as const, eventId: FULL, bookingId: RES, secret: "s".repeat(64), people: 2, duplicate: false };

  it("retirar el permiso avisa al servidor solo con los hitos de este navegador y reintenta si falla", async () => {
    localStorage.setItem("c", "granted");
    rpc.mockResolvedValue({ data: { ok: true }, error: null });
    const m = await load();
    await m.trackTripReservationCreated(booking);
    rpc.mockReset(); rpc.mockResolvedValue({ data: null, error: { message: "sin red" } });
    localStorage.setItem("c", "denied"); revoke();
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith("revoke_trip_ad_consent", { p_event_ids: [`reserva.${RES}`] }));
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(booking.secret);
    expect(localStorage.getItem("reybaud_ad_revoke_pending")).toBe("1");
    rpc.mockReset(); rpc.mockResolvedValue({ data: null, error: null });
    await m.syncAdConsentWithdrawal();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("reybaud_ad_revoke_pending")).toBeNull();
    await m.syncAdConsentWithdrawal();
    expect(rpc).toHaveBeenCalledTimes(1);
    // fuera del sitio público no hay nada que retirar
    localStorage.setItem("host", "preview"); localStorage.setItem("reybaud_ad_revoke_pending", "1"); rpc.mockReset();
    await m.syncAdConsentWithdrawal();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["full", "mini"] as const)("en vistas previas o localhost no informa ni registra nada (%s)", async (modality) => {
    localStorage.setItem("c", "granted"); localStorage.setItem("host", "preview");
    const t = await load();
    t.captureAttribution("?utm_source=ig");
    expect(localStorage.getItem("reybaud_ad_attribution")).toBeNull();
    t.trackTripCheckoutStart(modality, FULL);
    await t.trackTripReservationCreated({ ...booking, modality });
    await t.trackTripPurchases(RES, booking.secret);
    expect(track).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("sin consentimiento no guarda campaña ni informa, pero deja el registro interno sin atribución", async () => {
    const t = await load();
    t.captureAttribution("?utm_source=ig");
    expect(localStorage.getItem("reybaud_ad_attribution")).toBeNull();
    t.trackTripCheckoutStart("full", FULL);
    rpc.mockResolvedValue({ data: { ok: true }, error: null });
    await t.trackTripReservationCreated(booking);
    await t.trackTripPurchases(RES, booking.secret);
    expect(track).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("record_trip_ad_booking", expect.objectContaining({ p_consent: false, p_attribution: {} }));
  });
  it("con consentimiento: inicio una vez por modalidad, reserva una vez y nunca en reintentos", async () => {
    localStorage.setItem("c", "granted");
    const t = await load();
    t.captureAttribution("?utm_source=ig&utm_campaign=sl27");
    t.captureAttribution("?camp=mini"); // visita sin campaña: conserva la anterior
    t.trackTripCheckoutStart("full", FULL); t.trackTripCheckoutStart("full", FULL); t.trackTripCheckoutStart("mini", FULL);
    expect(track.mock.calls.map(c => [c[0], c[1].content_category])).toEqual([["InitiateCheckout", "training_camp_full"], ["InitiateCheckout", "training_camp_mini"]]);
    track.mockReset(); rpc.mockResolvedValue({ data: { ok: true }, error: null });
    await t.trackTripReservationCreated({ ...booking, duplicate: true });
    expect(track).not.toHaveBeenCalled(); expect(rpc).not.toHaveBeenCalled();
    await t.trackTripReservationCreated(booking); await t.trackTripReservationCreated(booking);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("CompleteRegistration", expect.objectContaining({ content_category: "training_camp_mini", num_items: 2 }), `reserva.${RES}`);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1].p_attribution).toMatchObject({ utm_source: "ig", utm_campaign: "sl27" });
    localStorage.setItem("c", "denied");
    expect(t.readAttribution()).toBeNull();
    expect(localStorage.getItem("reybaud_ad_attribution")).toBeNull();
  });
  it("compra: solo la registrada por el servidor, una vez por reserva, con valor y moneda", async () => {
    localStorage.setItem("c", "granted");
    const t = await load();
    rpc.mockResolvedValue({ data: [{ event_id: `purchase.${RES}`, value: 585000, currency: "ARS", modality: "full", trip_id: FULL }], error: null });
    await t.trackTripPurchases(RES, booking.secret); await t.trackTripPurchases(RES, booking.secret);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("Purchase", expect.objectContaining({ value: 585000, currency: "ARS", content_category: "training_camp_full" }), `purchase.${RES}`);
    track.mockReset(); localStorage.removeItem("reybaud_ad_sent");
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    await t.trackTripPurchases(RES, booking.secret);
    rpc.mockResolvedValue({ data: [{ event_id: "purchase.x", value: 0 }], error: null });
    await t.trackTripPurchases(RES, booking.secret);
    expect(track).not.toHaveBeenCalled();
  });
});
