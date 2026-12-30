import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { downloadFileBlob } from "@/lib/printBlob";
import {
  buildNoCambioLabelFile,
  downloadNiimbotKit,
  type NiimbotLabelFile,
} from "@/lib/niimbotLabelKit";

interface Props {
  /** Etiquetas identificatorias ya generadas (pedido, preventa o cambio). */
  idLabels: NiimbotLabelFile[];
  loading?: boolean;
  /** "pedido" | "cambio": sólo cambia el rótulo de la primera etiqueta. */
  kind?: "pedido" | "cambio";
}

const LabelCard = ({ file, onDownload, disabled }: { file: NiimbotLabelFile; onDownload: () => void; disabled: boolean }) => (
  <div className="min-w-0 rounded-lg border border-border bg-muted/20 p-2 space-y-2">
    <div className="bg-white rounded p-1 flex items-center justify-center">
      <img src={file.url} alt={file.title} className="max-w-full max-h-[28dvh] object-contain" />
    </div>
    <p className="text-[11px] text-muted-foreground truncate">{file.title}</p>
    <Button size="sm" variant="outline" className="w-full h-9" disabled={disabled} onClick={onDownload}
      aria-label={`Descargar PNG · ${file.title}`}>
      <Download className="w-3 h-3 mr-1" /> Descargar PNG
    </Button>
  </div>
);

/**
 * Cuerpo único de «Etiquetas NIIMBOT»: identificatoria + advertencia «Sin cambio»,
 * dos PNG 40×30 mm separados, con descarga individual y descarga conjunta.
 */
const NiimbotLabelKit = ({ idLabels, loading = false, kind = "pedido" }: Props) => {
  const { toast } = useToast();
  const [warning, setWarning] = useState<NiimbotLabelFile | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let made: NiimbotLabelFile | null = null;
    buildNoCambioLabelFile()
      .then((f) => {
        if (cancelled) { URL.revokeObjectURL(f.url); return; }
        made = f;
        setWarning(f);
      })
      .catch((e: any) =>
        !cancelled && toast({ title: "No se pudo generar la advertencia", description: e?.message, variant: "destructive" }));
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const count = idLabels.length;
  const ready = !loading && count > 0 && !!warning;

  const downloadAll = async () => {
    if (!warning || busy) return;
    setBusy(true);
    try {
      await downloadNiimbotKit(idLabels, warning);
    } catch (e: any) {
      toast({ title: "No se pudo descargar", description: e?.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 min-w-0">
      <div className="space-y-1.5">
        <p className="text-xs font-semibold">
          1 · {kind === "cambio" ? "Etiqueta del cambio" : count > 1 ? `Etiquetas de los pedidos (${count})` : "Etiqueta del pedido"}
        </p>
        {loading || count === 0 ? (
          <div className="py-8 flex items-center justify-center text-sm text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Generando etiquetas…
          </div>
        ) : (
          <div className={`grid grid-cols-1 gap-3 max-h-[40dvh] overflow-y-auto ${count > 1 ? "sm:grid-cols-2" : ""}`}>
            {idLabels.map((f) => (
              <LabelCard key={f.id} file={f} disabled={busy} onDownload={() => downloadFileBlob(f.blob, f.filename)} />
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-semibold">2 · Advertencia «Sin cambio»</p>
        {warning ? (
          <div className="sm:max-w-[50%]">
            <LabelCard file={warning} disabled={busy} onDownload={() => downloadFileBlob(warning.blob, warning.filename)} />
          </div>
        ) : (
          <div className="py-6 flex items-center justify-center text-sm text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Generando advertencia…
          </div>
        )}
        {count > 1 && (
          <p className="text-[11px] text-muted-foreground">Es la misma para todos: imprimí {count} copias, una por pedido.</p>
        )}
      </div>

      <Button className="w-full sm:w-auto" disabled={!ready || busy} onClick={downloadAll}>
        {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Download className="w-4 h-4 mr-1" />}
        {count > 1 ? "Descargar todas (ZIP)" : "Descargar las dos"}
      </Button>
      <p className="text-[11px] text-muted-foreground">
        Son dos etiquetas separadas de 40 × 30 mm. Importá cada PNG como imagen en la app NIIMBOT para imprimir.
        Si el navegador sólo baja una, usá «Descargar PNG» en cada etiqueta.
      </p>
    </div>
  );
};

export default NiimbotLabelKit;
