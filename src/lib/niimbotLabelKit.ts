import JSZip from "jszip";
import { downloadFileBlob } from "@/lib/printBlob";
import { NO_CAMBIO_FILENAME, renderNoCambioNiimbotLabel } from "@/lib/depositoPolicyLabels";

/**
 * «Etiquetas NIIMBOT»: única salida de etiquetas de pedidos, preventas y cambios.
 * Siempre son dos PNG 40×30 mm independientes: la identificatoria y la
 * advertencia «Sin cambio». Nunca se fusionan en una sola imagen.
 */
export const NIIMBOT_KIT_SIZE = "40x30" as const;
export const NIIMBOT_KIT_PX = { width: 480, height: 360 } as const;

export interface NiimbotLabelFile {
  id: string;
  title: string;
  filename: string;
  blob: Blob;
  url: string;
}

export const NO_CAMBIO_LABEL_ID = "sin-cambio";

export const buildNoCambioLabelFile = async (): Promise<NiimbotLabelFile> => {
  const blob = await renderNoCambioNiimbotLabel();
  return {
    id: NO_CAMBIO_LABEL_ID,
    title: "Advertencia · Sin cambio",
    filename: NO_CAMBIO_FILENAME,
    blob,
    url: URL.createObjectURL(blob),
  };
};

/** Archivos del juego, en orden: identificatorias y, al final, una advertencia. */
export const niimbotKitFiles = (
  idLabels: NiimbotLabelFile[],
  warning: NiimbotLabelFile,
): NiimbotLabelFile[] => [...idLabels, warning];

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/**
 * Descarga el juego en una sola operación. Un pedido: dos PNG seguidos.
 * Varios pedidos: un ZIP con cada PNG por separado (una sola advertencia,
 * para imprimir tantas copias como pedidos).
 */
export const downloadNiimbotKit = async (
  idLabels: NiimbotLabelFile[],
  warning: NiimbotLabelFile,
): Promise<"png" | "zip"> => {
  const files = niimbotKitFiles(idLabels, warning);
  if (idLabels.length <= 1) {
    for (let i = 0; i < files.length; i++) {
      if (i > 0) await wait(450);
      downloadFileBlob(files[i].blob, files[i].filename);
    }
    return "png";
  }
  const zip = new JSZip();
  files.forEach((f, i) => zip.file(`${String(i + 1).padStart(3, "0")}_${f.filename}`, f.blob));
  const blob = await zip.generateAsync({ type: "blob" });
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFileBlob(blob, `etiquetas-niimbot-${stamp}-${idLabels.length}.zip`);
  return "zip";
};
