// Texto del aviso de baja. Puro: se prueba desde src/lib/bajaEscuela.test.ts.
const WHATSAPP_URL = "https://wa.me/5491140312299";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const dmy = (iso: string) => { const [y, m, d] = iso.substring(0, 10).split("-"); return `${d}/${m}/${y}`; };

export interface BajaEmailInput {
  nombre: string | null;
  /** Baja aprobada con cobertura paga: último día con acceso y primer día sin plan. null = baja inmediata. */
  programada: { hasta: string; desde: string } | null;
  /** Mercado Pago todavía no confirmó la cancelación del débito automático: no se le asegura que ya está cancelado. */
  mpPendiente?: boolean;
}

export function buildBajaEmail(input: BajaEmailInput): { subject: string; html: string; label: string } {
  const hola = input.nombre ? `Hola ${esc(input.nombre)},` : "Hola,";
  const p = "font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;margin:0 0 14px;";
  const cobros = input.mpPendiente
    ? "Ya detuvimos la renovación de tu plan. Estamos terminando de cancelar el débito automático en Mercado Pago: si llegás a ver un cobro, avisanos y lo resolvemos."
    : "No se van a generar renovaciones ni nuevos cobros.";
  const body = input.programada
    ? `<p style="${p}">Tu solicitud de baja de la escuela quedó aprobada.</p>
       <p style="${p}">Como ya tenés tu mensualidad cubierta, conservás tu plan, tu grupo y tu acceso <strong>hasta el ${dmy(input.programada.hasta)} inclusive</strong>. La baja rige desde el ${dmy(input.programada.desde)}.</p>
       <p style="${p}">${cobros}</p>`
    : `<p style="${p}">Tu baja de la escuela ya está procesada. ${cobros}</p>`;
  const html = `<div style="max-width:520px;margin:0 auto;padding:24px 20px;background:#ffffff;">
    <p style="${p}">${hola}</p>
    ${body}
    <p style="${p}">Tu historial se conserva y podés volver cuando quieras eligiendo un plan.</p>
    <p style="${p}">Si tenés alguna duda, <a href="${WHATSAPP_URL}" style="color:#c2410c;">escribinos por WhatsApp</a>.</p>
    <p style="${p}">Escuela de Ciclismo Reybaud</p>
  </div>`;
  return input.programada
    ? { subject: "Tu baja quedó aprobada", html, label: "baja_programada" }
    : { subject: "Tu baja fue procesada", html, label: "baja_confirmada" };
}
