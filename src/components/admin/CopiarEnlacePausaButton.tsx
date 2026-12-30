import { useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/currency";
import { formatPeriodoPausa, pausaBloqueoCopy } from "@/lib/pausaProgramada";
import { pausaOfertaUrl, type PausaOfertaEnlace } from "@/lib/pausaOferta";

/**
 * Crea o reutiliza el enlace personal de pausa del próximo mes y lo copia. No genera ninguna cuota ni envía nada:
 * la cuota recién se crea cuando el propio alumno acepta desde su cuenta.
 */
export default function CopiarEnlacePausaButton({ alumnoId }: { alumnoId: string }) {
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const inflight = useRef(false);

  const handle = async () => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setManual(null);
    try {
      const { data, error } = await supabase.rpc("admin_pausa_oferta_enlace" as any, { p_alumno_id: alumnoId } as any);
      if (error) throw new Error(error.message);
      const r = data as unknown as PausaOfertaEnlace | null;
      if (!r || !r.ok || !r.token) {
        toast.error("No se generó el enlace de pausa", {
          description: r?.oferta_estado === "bloqueada" && r.bloqueo !== "inconsistente"
            ? pausaBloqueoCopy(r.bloqueo, r.detalle)
            : "Hay una pausa o una cuota de ese mes que no coincide con el mes completo. Revisala antes de compartir el enlace.",
        });
        return;
      }
      const url = pausaOfertaUrl(r.token);
      const resumen = `${formatPeriodoPausa(r.periodo_inicio!, r.periodo_fin!)} · ${formatPrice(Number(r.precio), r.moneda || "ARS")}`;
      const nota = r.oferta_estado === "pagada" ? "La pausa de ese mes ya está paga."
        : r.oferta_estado === "disponible" ? "Todavía no se generó ninguna cuota: se crea cuando el alumno acepta."
        : "Ya hay una cuota de pausa para ese mes: el alumno la paga desde el enlace.";
      try {
        await navigator.clipboard.writeText(url);
        toast.success(`Enlace de pausa copiado · ${resumen}`, { description: `${nota} No se envió ningún mensaje.` });
      } catch {
        setManual(url);
        toast.message(`Enlace de pausa listo · ${resumen}`, { description: "No pudimos copiarlo solo: copialo del recuadro." });
      }
    } catch (e: any) {
      toast.error("No se generó el enlace de pausa", { description: e?.message });
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="text-xs h-8 px-2" onClick={handle} disabled={busy}>
        <Link2 className="w-3.5 h-3.5 mr-1" /> {busy ? "Generando…" : "Copiar enlace de pausa"}
      </Button>
      {manual && (
        <input readOnly value={manual} aria-label="Enlace de pausa" onFocus={(e) => e.currentTarget.select()}
          className="basis-full w-full rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground" />
      )}
    </>
  );
}
