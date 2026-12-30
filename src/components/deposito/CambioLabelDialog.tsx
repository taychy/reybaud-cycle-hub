import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tag } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  buildCambioLabelPreview,
  type CambioLabelData,
  type CambioLabelPreview,
} from "@/lib/cambioLabels";
import { NIIMBOT_KIT_SIZE } from "@/lib/niimbotLabelKit";
import NiimbotLabelKit from "@/components/deposito/NiimbotLabelKit";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: CambioLabelData | null;
}

/** «Etiquetas NIIMBOT» de un cambio: identificatoria con QR + advertencia. */
const CambioLabelDialog = ({ open, onOpenChange, data }: Props) => {
  const { toast } = useToast();
  const [preview, setPreview] = useState<CambioLabelPreview | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPreview(null);
    if (!open || !data) { setLoading(false); return; }
    let cancelled = false;
    let made: CambioLabelPreview | null = null;
    setLoading(true);
    buildCambioLabelPreview(data, NIIMBOT_KIT_SIZE)
      .then((p) => {
        if (cancelled) { URL.revokeObjectURL(p.url); return; }
        made = p;
        setPreview(p);
      })
      .catch((e: any) =>
        !cancelled && toast({ title: "No se pudo generar la etiqueta", description: e.message, variant: "destructive" }),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data?.id, data?.producto, data?.variante, data?.sede]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto grid-cols-1 p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <Tag className="w-4 h-4" /> Etiquetas NIIMBOT
          </DialogTitle>
          <DialogDescription>
            Para la bolsa del reemplazo antes de pasarlo a camioneta: etiqueta del cambio y advertencia «Sin cambio», 40 × 30 mm.
          </DialogDescription>
        </DialogHeader>

        {open && <NiimbotLabelKit idLabels={preview ? [preview] : []} loading={loading} kind="cambio" />}

        <p className="text-[11px] text-muted-foreground">
          El QR identifica este cambio para los controles de camioneta. No reemplaza la etiqueta QR del producto.
        </p>
      </DialogContent>
    </Dialog>
  );
};

export default CambioLabelDialog;
