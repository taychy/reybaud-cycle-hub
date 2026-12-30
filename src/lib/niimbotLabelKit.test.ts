import { beforeEach, describe, expect, it, vi } from "vitest";

const qr = vi.hoisted(() => ({ payloads: [] as string[] }));
vi.mock("qrcode", () => ({
  default: { toCanvas: vi.fn(async (_c: unknown, text: string) => { qr.payloads.push(text); }) },
}));
const dl = vi.hoisted(() => ({ files: [] as { name: string; blob: Blob }[] }));
vi.mock("@/lib/printBlob", () => ({
  downloadFileBlob: (blob: Blob, name: string) => { dl.files.push({ name, blob }); },
}));

import { buildOrderNiimbotPreviews } from "./orderNiimbotLabels";
import { buildCambioLabelPreview } from "./cambioLabels";
import { NO_CAMBIO_FILENAME, NO_CAMBIO_LINES, renderNoCambioNiimbotLabel } from "./depositoPolicyLabels";
import { buildNoCambioLabelFile, downloadNiimbotKit, NIIMBOT_KIT_PX, NIIMBOT_KIT_SIZE, niimbotKitFiles } from "./niimbotLabelKit";
import type { PreorderLabelData } from "./preorderLabels";

/** Lienzo de prueba: registra textos, fuentes y tamaño de cada PNG generado. */
type Drawn = { texts: string[]; fonts: string[]; width: number; height: number; images: number };
let canvases: Drawn[] = [];
let seq = 0;

beforeEach(() => {
  canvases = []; qr.payloads.length = 0; dl.files.length = 0; seq = 0;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    const rec: Drawn = { texts: [], fonts: [], width: 0, height: 0, images: 0 };
    (this as any).__rec = rec;
    const ctx: any = {
      font: "", fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "", textBaseline: "",
      fillRect() {}, strokeRect() {}, beginPath() {}, stroke() {}, roundRect() {},
      drawImage() { rec.images++; },
      measureText: (t: string) => ({ width: t.length * 10 }),
      fillText(t: string) { rec.texts.push(t); rec.fonts.push(ctx.font); },
    };
    return ctx;
  } as any);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) {
    const rec: Drawn = (this as any).__rec;
    rec.width = this.width; rec.height = this.height;
    canvases.push(rec);
    cb(new Blob([`png-${++seq}`], { type: "image/png" }));
  } as any);
  (URL as any).createObjectURL = vi.fn(() => `blob:test-${seq}`);
  (URL as any).revokeObjectURL = vi.fn();
});

const pedido: PreorderLabelData = {
  id: "11111111-2222-3333-4444-555555555555",
  alumno_id: "aaaaaaaa-0000-0000-0000-000000000001",
  short_number: 120,
  producto_nombre: "Jersey Reybaud",
  cantidad: 1,
  items: [{ producto_nombre: "Jersey Reybaud", cantidad: 1, variante: { talle: "M" } }],
  precio_total: 90000, sena_monto: 0, saldo_pendiente: 90000, moneda: "ARS",
  estado_pago_sena: "confirmada",
  sede_nombre: "Palermo",
  alumno_nombre: "Persona Ficticia",
};

const expectSize = (c: Drawn) => {
  expect(NIIMBOT_KIT_SIZE).toBe("40x30");
  expect({ width: c.width, height: c.height }).toEqual(NIIMBOT_KIT_PX);
};

describe("Etiquetas NIIMBOT · dos PNG 40×30 independientes", () => {
  it("advertencia: texto exacto, negrita negra, sin QR y con el nombre de archivo histórico", async () => {
    const blob = await renderNoCambioNiimbotLabel();
    expect(blob.type).toBe("image/png");
    expect(canvases).toHaveLength(1);
    expectSize(canvases[0]);
    expect(canvases[0].texts).toEqual(["IMPORTANTE", "SIN CAMBIO", "SI SE RETIRA", "LA ETIQUETA", "O SE PRUEBA", "TRANSPIRADO"]);
    expect(NO_CAMBIO_LINES.map((l) => l.text)).toEqual(canvases[0].texts);
    canvases[0].fonts.forEach((f) => expect(f.startsWith("900 ")).toBe(true));
    expect(qr.payloads).toEqual([]);
    expect(canvases[0].images).toBe(0);
    expect(NO_CAMBIO_FILENAME).toBe("reybaud-sin-cambio-niimbot-40x30.png");
  });

  it("pedido normal: identificatoria con datos y QR reales + advertencia, en archivos distintos", async () => {
    const [id] = await buildOrderNiimbotPreviews([pedido]);
    const warning = await buildNoCambioLabelFile();
    expect(canvases).toHaveLength(2);
    canvases.forEach(expectSize);
    const t = canvases[0].texts;
    expect(t).toContain("#120");
    expect(t).toContain("REYBAUD");
    expect(t).toContain("PERSONA FICTICIA");
    expect(t).toContain("SEDE: PALERMO");
    expect(t).toContain("JERSEY REYBAUD");
    expect(t).toContain("TALLE M · CANT. 1");
    expect(t).toContain("A COBRAR");
    expect(qr.payloads).toEqual([`${window.location.origin}/pagar-preventas-alumno/${pedido.alumno_id}`]);
    // La advertencia no se mezcla en la identificatoria ni al revés.
    expect(t).not.toContain("SIN CAMBIO");
    expect(canvases[1].texts).not.toContain("#120");
    const files = niimbotKitFiles([id], warning);
    expect(files.map((f) => f.filename)).toEqual(["etiqueta-120-persona-ficticia.png", NO_CAMBIO_FILENAME]);
    expect(files[0].blob).not.toBe(files[1].blob);
  });

  it("pedido histórico: sin número corto, sin ítems ni sede y ya pagado", async () => {
    const historico: PreorderLabelData = {
      id: "abcdef12-0000-0000-0000-000000000000",
      producto_nombre: "Calza corta", cantidad: 2, variante: { talle: "L" },
      precio_total: 50000, sena_monto: 50000, saldo_pendiente: 0, moneda: "ARS",
      estado_pago_sena: "confirmada", alumno_nombre: null,
    };
    const [id] = await buildOrderNiimbotPreviews([historico]);
    const warning = await buildNoCambioLabelFile();
    canvases.forEach(expectSize);
    const t = canvases[0].texts;
    expect(t).toContain("#ABCDEF12");
    expect(t).toContain("—");
    expect(t).toContain("SEDE: A DEFINIR");
    expect(t).toContain("CALZA CORTA");
    expect(t).toContain("TALLE L · CANT. 2");
    expect(t).toContain("PAGADO ✓");
    expect(qr.payloads).toEqual([]); // pagado: sin QR de cobro
    expect(canvases[1].texts[0]).toBe("IMPORTANTE");
    expect(id.filename).toBe("etiqueta-abcdef12-cliente.png");
    expect(warning.filename).toBe(NO_CAMBIO_FILENAME);
  });

  it("cambio: identificatoria con QR del cambio + advertencia", async () => {
    const id = await buildCambioLabelPreview({
      id: "cambio-uuid-1", alumno_nombre: "Persona Ficticia", producto: "Jersey Reybaud",
      variante: "Talle L", sede: "Nordelta", order_number: 88,
    });
    const warning = await buildNoCambioLabelFile();
    canvases.forEach(expectSize);
    const t = canvases[0].texts;
    expect(t).toEqual(expect.arrayContaining(["CAMBIO", "PEDIDO #88 · REYBAUD", "PERSONA FICTICIA", "JERSEY REYBAUD", "TALLE L", "SEDE: NORDELTA"]));
    expect(qr.payloads).toEqual(["RBCAM1:cambio-uuid-1"]);
    expect(canvases[0].images).toBe(1);
    expect(niimbotKitFiles([id], warning).map((f) => f.filename)).toEqual(["cambio-pedido-88-persona-ficticia.png", NO_CAMBIO_FILENAME]);
  });

  it("una sola operación baja los dos PNG por separado; varios pedidos van en un ZIP sin fusionar", async () => {
    const [id] = await buildOrderNiimbotPreviews([pedido]);
    const warning = await buildNoCambioLabelFile();
    expect(await downloadNiimbotKit([id], warning)).toBe("png");
    expect(dl.files.map((f) => f.name)).toEqual(["etiqueta-120-persona-ficticia.png", NO_CAMBIO_FILENAME]);
    expect(dl.files[0].blob).toBe(id.blob);
    expect(dl.files[1].blob).toBe(warning.blob);

    dl.files.length = 0;
    const varios = await buildOrderNiimbotPreviews([pedido, { ...pedido, id: "22222222-0000-0000-0000-000000000000", short_number: 121 }]);
    expect(await downloadNiimbotKit(varios, warning)).toBe("zip");
    expect(dl.files).toHaveLength(1);
    expect(dl.files[0].name).toMatch(/^etiquetas-niimbot-\d{4}-\d{2}-\d{2}-2\.zip$/);
  });
});
