import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Loader2, Printer, Tag } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  buildPruebaLabelPreviews,
  downloadPruebaLabelPreviews,
  printPruebaLabelPreviews,
  type PruebaLabelPreview,
  type PruebaLabelSize,
} from "@/lib/pruebaLabels";
import type { PruebaLabelData } from "@/lib/pruebasPreparacion";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: PruebaLabelData[];
}

const SIZES: { value: PruebaLabelSize; label: string }[] = [
  { value: "40x30", label: "40 × 30 mm" },
  { value: "50x30", label: "50 × 30 mm" },
  { value: "50x40", label: "50 × 40 mm" },
];

const PruebaLabelsDialog = ({ open, onOpenChange, labels }: Props) => {
  const { toast } = useToast();
  const [size, setSize] = useState<PruebaLabelSize>("40x30");
  const [previews, setPreviews] = useState<PruebaLabelPreview[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const labelsKey = labels.map((label) => label.id).join(",");

  useEffect(() => {
    if (!open || !labels.length) return;
    let cancelled = false;
    setBusy("preview");
    buildPruebaLabelPreviews(labels, size)
      .then((items) => {
        if (cancelled) {
          items.forEach((item) => URL.revokeObjectURL(item.url));
          return;
        }
        setPreviews((previous) => {
          previous.forEach((item) => URL.revokeObjectURL(item.url));
          return items;
        });
      })
      .catch((error: any) =>
        toast({ title: "No se pudieron generar las etiquetas", description: error.message, variant: "destructive" }),
      )
      .finally(() => !cancelled && setBusy(null));
    return () => { cancelled = true; };
    // Las etiquetas se regeneran sólo al cambiar el conjunto o el tamaño.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, labelsKey, size]);

  useEffect(() => {
    if (!open) {
      setPreviews((previous) => {
        previous.forEach((item) => URL.revokeObjectURL(item.url));
        return [];
      });
    }
  }, [open]);

  const run = async (key: string, action: () => Promise<void>) => {
    try {
      setBusy(key);
      await action();
    } catch (error: any) {
      toast({ title: "No se pudo completar la acción", description: error.message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const count = labels.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="w-4 h-4" /> Etiquetas de prueba ({count})
          </DialogTitle>
          <DialogDescription>
            Una por prenda. PRUEBA · NO COBRAR, sin QR, enlaces de pago ni datos privados.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">Tamaño Niimbot</span>
          <Select value={size} onValueChange={(value) => setSize(value as PruebaLabelSize)}>
            <SelectTrigger className="w-[150px] h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SIZES.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {previews.map((preview) => (
            <div key={preview.id} className="rounded-lg border border-border bg-white p-2 flex items-center justify-center min-h-[150px]">
              <img src={preview.url} alt={preview.title} className="max-w-full max-h-[260px] object-contain" />
            </div>
          ))}
        </div>
        {busy === "preview" && <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>}

        <div className="flex gap-2 flex-wrap">
          <Button
            disabled={!previews.length || !!busy}
            onClick={() => run("print", () => printPruebaLabelPreviews(previews, size))}
          >
            {busy === "print" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Printer className="w-4 h-4 mr-1" />}
            Imprimir {count > 1 ? "todas" : "etiqueta"}
          </Button>
          <Button
            variant="outline"
            disabled={!previews.length || !!busy}
            onClick={() => run("download", () => downloadPruebaLabelPreviews(previews))}
          >
            {busy === "download" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Download className="w-4 h-4 mr-1" />}
            Descargar {count > 1 ? "ZIP" : "PNG"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PruebaLabelsDialog;
