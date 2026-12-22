import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { captureAttribution } from "@/lib/tripAdTracking";
import { getMarketingConsent, hasMetaPixel, flushMetaOutbox, initMetaPixel, setMarketingConsent, trackMetaEvent } from "@/lib/metaPixel";

/** Show marketing consent only on public event pages, where the pixel is relevant. */
export default function MetaEventTracking() {
  const { pathname } = useLocation();
  const isEvent = /^\/(eventos\/[^/]+|san-luis-2027)\/?$/.test(pathname);
  const [consent, setConsent] = useState(getMarketingConsent);
  useEffect(() => {
    if (!isEvent || consent !== "granted") return;
    initMetaPixel();
    captureAttribution();
    trackMetaEvent("PageView");
    trackMetaEvent("ViewContent");
    flushMetaOutbox();
  }, [isEvent, pathname, consent]);
  if (!isEvent || !hasMetaPixel() || consent !== null) return null;
  return (
    <aside role="dialog" aria-label="Preferencias de publicidad" className="fixed bottom-20 left-4 right-4 z-[100] mx-auto max-w-md rounded-xl border border-border bg-background p-4 shadow-xl">
      <p className="text-sm font-semibold">Ayudanos a mejorar tu experiencia</p>
      <p className="mt-1 text-xs text-muted-foreground">Con tu permiso usamos el píxel de Meta (Instagram y Facebook) para medir las visitas, cuándo se inicia o se crea una reserva, el valor de la seña cuando se acredita y la campaña o el anuncio desde el que llegaste. Nunca enviamos tu nombre, email, teléfono, documento ni el enlace privado de tu reserva. Es opcional y podés cambiar tu decisión cuando quieras desde la Política de privacidad.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded-lg border border-border px-4 py-2 text-xs" onClick={() => { setMarketingConsent("denied"); setConsent("denied"); }}>No, gracias</button>
        <button type="button" className="rounded-lg bg-primary px-4 py-2 text-xs text-primary-foreground" onClick={() => { setMarketingConsent("granted"); setConsent("granted"); }}>Aceptar</button>
      </div>
      <a className="mt-2 block text-xs underline" href="/politica-privacidad">Política de privacidad</a>
    </aside>
  );
}

/** Decisión vigente y forma de cambiarla o revocarla en cualquier momento (Política de privacidad). */
export function AdConsentControl() {
  const [consent, setConsent] = useState(getMarketingConsent);
  if (!hasMetaPixel()) return null;
  const set = (v: "granted" | "denied") => { setMarketingConsent(v); setConsent(v); };
  return (
    <div className="rounded-lg border border-border p-4 space-y-3" role="group" aria-label="Medición publicitaria">
      <p role="status" className="text-sm text-foreground">Tu decisión actual: {consent === "granted" ? "medición publicitaria aceptada" : consent === "denied" ? "medición publicitaria rechazada" : "sin decidir"}.</p>
      {consent === "granted"
        ? <button type="button" className="rounded-lg border border-border px-4 py-2 text-sm" onClick={() => set("denied")}>Retirar mi consentimiento</button>
        : <button type="button" className="rounded-lg border border-border px-4 py-2 text-sm" onClick={() => set("granted")}>Aceptar la medición publicitaria</button>}
    </div>
  );
}
