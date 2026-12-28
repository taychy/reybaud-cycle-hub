import JSZip from "jszip";
import { downloadFileBlob, printImageBlobs } from "@/lib/printBlob";
import type { PruebaLabelData } from "@/lib/pruebasPreparacion";

export type PruebaLabelSize = "40x30" | "50x30" | "50x40";

const SIZE_MM: Record<PruebaLabelSize, { w: number; h: number }> = {
  "40x30": { w: 40, h: 30 },
  "50x30": { w: 50, h: 30 },
  "50x40": { w: 50, h: 40 },
};

const PX_PER_MM = 12;

export interface PruebaLabelPreview {
  id: string;
  title: string;
  filename: string;
  blob: Blob;
  url: string;
}

const slug = (value: string): string =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 45);

const fitText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight = "700",
  family = "system-ui, -apple-system, sans-serif",
): number => {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && px > 10) {
    px -= 1;
    ctx.font = `${weight} ${px}px ${family}`;
  }
  let output = text;
  while (ctx.measureText(output).width > maxWidth && output.length > 4) output = output.slice(0, -2);
  ctx.fillText(output === text ? text : `${output}…`, x, y);
  return px;
};

/** Etiqueta térmica informativa: deliberadamente sin QR, URL ni datos de pago. */
const renderPruebaLabel = async (data: PruebaLabelData, size: PruebaLabelSize): Promise<Blob> => {
  const mm = SIZE_MM[size];
  const width = Math.round(mm.w * PX_PER_MM);
  const height = Math.round(mm.h * PX_PER_MM);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo generar la etiqueta.");

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#000";
  ctx.textBaseline = "top";
  const pad = Math.round(1.5 * PX_PER_MM);
  const textWidth = width - pad * 2;
  let y = pad;

  const titleSize = fitText(ctx, "PRUEBA · NO COBRAR", pad, y, textWidth, Math.round(3.2 * PX_PER_MM), "900");
  y += titleSize + Math.round(0.8 * PX_PER_MM);
  const studentSize = fitText(ctx, data.alumno_nombre.toUpperCase(), pad, y, textWidth, Math.round(2.7 * PX_PER_MM), "800");
  y += studentSize + Math.round(0.6 * PX_PER_MM);
  const productSize = fitText(ctx, data.producto.toUpperCase(), pad, y, textWidth, Math.round(2.3 * PX_PER_MM), "800");
  y += productSize + Math.round(0.5 * PX_PER_MM);
  const variantSize = fitText(ctx, data.variante.toUpperCase(), pad, y, textWidth, Math.round(2.5 * PX_PER_MM), "900");
  y += variantSize + Math.round(0.7 * PX_PER_MM);

  ctx.font = `700 ${Math.round(1.5 * PX_PER_MM)}px ui-monospace, monospace`;
  ctx.fillText("REYBAUD · PRENDA EN PRUEBA", pad, y);
  ctx.font = `700 ${Math.round(1.35 * PX_PER_MM)}px ui-monospace, monospace`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(`ID: ${data.id.toUpperCase()}`, pad, height - pad);

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No se pudo generar la etiqueta."))),
      "image/png",
    ),
  );
};

export const buildPruebaLabelPreviews = async (
  labels: PruebaLabelData[],
  size: PruebaLabelSize = "40x30",
): Promise<PruebaLabelPreview[]> => {
  const previews: PruebaLabelPreview[] = [];
  for (const label of labels) {
    const blob = await renderPruebaLabel(label, size);
    previews.push({
      id: label.id,
      title: `${label.producto} · ${label.variante}`,
      filename: `prueba-${label.id.slice(0, 8)}-${slug(label.alumno_nombre)}.png`,
      blob,
      url: URL.createObjectURL(blob),
    });
  }
  return previews;
};

export const printPruebaLabelPreviews = async (
  previews: PruebaLabelPreview[],
  size: PruebaLabelSize,
): Promise<void> => {
  const mm = SIZE_MM[size];
  await printImageBlobs(previews.map((preview) => preview.blob), {
    pageSize: `${mm.w}mm ${mm.h}mm`,
    title: "Etiquetas de prueba · NO COBRAR",
  });
};

export const downloadPruebaLabelPreviews = async (previews: PruebaLabelPreview[]): Promise<void> => {
  if (!previews.length) return;
  if (previews.length === 1) {
    downloadFileBlob(previews[0].blob, previews[0].filename);
    return;
  }
  const zip = new JSZip();
  previews.forEach((preview, index) =>
    zip.file(`${String(index + 1).padStart(3, "0")}_${preview.filename}`, preview.blob),
  );
  const blob = await zip.generateAsync({ type: "blob" });
  downloadFileBlob(blob, `etiquetas-pruebas-niimbot-${previews.length}.zip`);
};
