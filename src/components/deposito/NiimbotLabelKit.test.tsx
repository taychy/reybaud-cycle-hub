import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

const mk = (id: string, filename: string) => ({ id, title: id, filename, blob: new Blob([id]), url: `blob:${id}` });
const lib = vi.hoisted(() => ({ downloads: [] as string[], kit: vi.fn(async () => "png") }));
vi.mock("@/lib/orderNiimbotLabels", () => ({
  buildOrderNiimbotPreviews: vi.fn(async (labels: any[], size: string) =>
    labels.map((l) => ({ id: l.id, title: `#${l.short_number} ${size}`, filename: `etiqueta-${l.short_number}.png`, blob: new Blob([l.id]), url: `blob:${l.id}` }))),
}));
vi.mock("@/lib/cambioLabels", () => ({
  buildCambioLabelPreview: vi.fn(async (d: any, size: string) => ({ id: d.id, title: `Cambio ${size}`, filename: "cambio-1.png", blob: new Blob(["c"]), url: "blob:c" })),
}));
vi.mock("@/lib/niimbotLabelKit", () => ({
  NIIMBOT_KIT_SIZE: "40x30",
  buildNoCambioLabelFile: vi.fn(async () => mk("Advertencia · Sin cambio", "reybaud-sin-cambio-niimbot-40x30.png")),
  downloadNiimbotKit: lib.kit,
}));
vi.mock("@/lib/printBlob", () => ({ downloadFileBlob: (_b: Blob, name: string) => { lib.downloads.push(name); } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import OrderLabelPrintDialog from "./OrderLabelPrintDialog";
import CambioLabelDialog from "./CambioLabelDialog";

const order = (n: number): any => ({ id: `o${n}`, short_number: n, producto_nombre: "Jersey", cantidad: 1, precio_total: 1, sena_monto: 0, saldo_pendiente: 1, moneda: "ARS" });

beforeEach(() => { lib.downloads.length = 0; lib.kit.mockClear(); (URL as any).revokeObjectURL = vi.fn(); });

const expectOnlyNiimbot = () => {
  expect(screen.getByText("Etiquetas NIIMBOT")).toBeInTheDocument();
  const text = document.body.textContent || "";
  expect(text).not.toMatch(/A4|PDF|Imprimir ahora|Tamaño/);
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.queryByRole("button", { name: /Imprimir/ })).toBeNull();
};

describe("Etiquetas NIIMBOT · única opción", () => {
  it("pedido: muestra las dos etiquetas 40×30, cada una descargable, y «Descargar las dos»", async () => {
    render(<OrderLabelPrintDialog open onOpenChange={() => {}} labels={[order(120)]} title="Pedido 120" />);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
    expectOnlyNiimbot();
    expect(screen.getByAltText("#120 40x30")).toBeInTheDocument();
    expect(screen.getByAltText("Advertencia · Sin cambio")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG · #120 40x30" }));
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG · Advertencia · Sin cambio" }));
    expect(lib.downloads).toEqual(["etiqueta-120.png", "reybaud-sin-cambio-niimbot-40x30.png"]);

    fireEvent.click(screen.getByRole("button", { name: "Descargar las dos" }));
    await waitFor(() => expect(lib.kit).toHaveBeenCalledTimes(1));
    const [ids, warning] = lib.kit.mock.calls[0] as any[];
    expect(ids.map((i: any) => i.filename)).toEqual(["etiqueta-120.png"]);
    expect(warning.filename).toBe("reybaud-sin-cambio-niimbot-40x30.png");
  });

  it("varios pedidos: una identificatoria por pedido y una sola advertencia, en ZIP", async () => {
    render(<OrderLabelPrintDialog open onOpenChange={() => {}} labels={[order(1), order(2), order(3)]} />);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(4));
    expectOnlyNiimbot();
    expect(screen.getByText(/imprimí 3 copias/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descargar todas (ZIP)" }));
    await waitFor(() => expect(lib.kit).toHaveBeenCalledTimes(1));
    expect((lib.kit.mock.calls[0] as any[])[0]).toHaveLength(3);
  });

  it("cambio: mismas dos etiquetas y la misma única opción", async () => {
    render(<CambioLabelDialog open onOpenChange={() => {}} data={{ id: "c1", alumno_nombre: "Persona Ficticia", producto: "Jersey", order_number: 88 }} />);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
    expectOnlyNiimbot();
    expect(screen.getByAltText("Cambio 40x30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descargar las dos" }));
    await waitFor(() => expect(lib.kit).toHaveBeenCalledTimes(1));
  });

  it("cerrado no genera nada", () => {
    render(<OrderLabelPrintDialog open={false} onOpenChange={() => {}} labels={[order(1)]} />);
    expect(screen.queryByText("Etiquetas NIIMBOT")).toBeNull();
  });
});
