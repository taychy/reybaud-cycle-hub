import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Smartphone, Monitor } from "lucide-react";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const looksHtml = (s: string) => /<\/?[a-z][\s\S]*?>/i.test(s);

/** Documento aislado para iframe sandbox (sin scripts). Texto plano conserva saltos de línea. */
export function buildPreviewDoc(content: string): string {
  const body = looksHtml(content)
    ? content
    : `<div style="white-space:pre-wrap;font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">${esc(content)}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:16px;background:#fff}img{max-width:100%;height:auto}</style></head><body>${body}</body></html>`;
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  subject: string;
  preheader: string;
  content: string;
}

/** Solo lectura: no guarda, no crea campañas ni envía. */
export default function BroadcastContentPreview({ open, onOpenChange, subject, preheader, content }: Props) {
  const [mode, setMode] = useState<"mobile" | "desktop">("mobile");
  const doc = useMemo(() => buildPreviewDoc(content), [content]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Vista previa del mail</DialogTitle>
          <DialogDescription>Solo para ver cómo queda. No se guarda ni se envía nada.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Button size="sm" variant={mode === "mobile" ? "default" : "outline"} aria-pressed={mode === "mobile"} onClick={() => setMode("mobile")}>
            <Smartphone className="h-4 w-4 mr-1" /> Celular
          </Button>
          <Button size="sm" variant={mode === "desktop" ? "default" : "outline"} aria-pressed={mode === "desktop"} onClick={() => setMode("desktop")}>
            <Monitor className="h-4 w-4 mr-1" /> Computadora
          </Button>
        </div>
        <div className="rounded-md border border-border p-3 text-sm space-y-1">
          <p><span className="text-muted-foreground">Asunto: </span><span className="font-medium">{subject || "(sin asunto)"}</span></p>
          <p><span className="text-muted-foreground">Preheader: </span>{preheader || "(sin preheader)"}</p>
        </div>
        <div className="flex-1 overflow-auto bg-muted/40 rounded-md p-3 min-h-0">
          <iframe
            title="Vista previa del contenido"
            sandbox=""
            srcDoc={doc}
            className="mx-auto block bg-white border border-border rounded"
            style={{ width: mode === "mobile" ? 375 : 600, maxWidth: "100%", height: "65vh" }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
