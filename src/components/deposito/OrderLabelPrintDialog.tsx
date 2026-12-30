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
import type { PreorderLabelData } from "@/lib/preorderLabels";
import { buildOrderNiimbotPreviews, type OrderLabelPreview } from "@/lib/orderNiimbotLabels";
import { NIIMBOT_KIT_SIZE } from "@/lib/niimbotLabelKit";
import NiimbotLabelKit from "@/components/deposito/NiimbotLabelKit";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: PreorderLabelData[];
  /** Detalle bajo el título, por ej. "Pedido #120". */
  title?: string;
}

/** «Etiquetas NIIMBOT» de pedidos y preventas: única opción de etiquetas. */
const OrderLabelPrintDialog = ({ open, onOpenChange, labels, title }: Props) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [previews, setPreviews] = useState<OrderLabelPreview[]>([]);

  useEffect(() => {
    setPreviews([]);
    if (!open || !labels.length) { setLoading(false); return; }
    let cancelled = false;
    let current: OrderLabelPreview[] = [];
    setLoading(true);
    buildOrderNiimbotPreviews(labels, NIIMBOT_KIT_SIZE)
      .then((items) => {
        if (cancelled) { items.forEach((i) => URL.revokeObjectURL(i.url)); return; }
        current = items;
        setPreviews(items);
      })
      .catch((e: any) => {
        if (!cancelled) toast({ title: "Error generando etiquetas", description: e.message, variant: "destructive" });
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      current.forEach((p) => URL.revokeObjectURL(p.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, labels.map((l) => l.id).join(",")]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto grid-cols-1 p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <Tag className="w-4 h-4" /> Etiquetas NIIMBOT
          </DialogTitle>
          <DialogDescription>
            {title ? `${title} · ` : ""}Etiqueta identificatoria y advertencia «Sin cambio», 40 × 30 mm.
          </DialogDescription>
        </DialogHeader>

        {labels.some((l) => (l.items?.length ?? 0) > 1) && (
          <p className="text-xs font-medium" role="note">
            Hay pedidos con varios productos. La etiqueta muestra el primero. Revisá el pedido completo antes de preparar el paquete.
          </p>
        )}

        {open && <NiimbotLabelKit idLabels={previews} loading={loading} kind="pedido" />}
      </DialogContent>
    </Dialog>
  );
};

export default OrderLabelPrintDialog;
