import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PruebasPreparacionSection from "./PruebasPreparacionSection";

const mocks = vi.hoisted(() => ({ from: vi.fn(), getUser: vi.fn(), rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: mocks.from, rpc: mocks.rpc, auth: { getUser: mocks.getUser } },
}));

vi.mock("@/components/deposito/PruebaLabelsDialog", () => ({
  default: ({ open, labels }: { open: boolean; labels: any[] }) =>
    open ? (
      <div data-testid="labels-dialog">
        {labels.map((l) => (
          <p key={l.id} data-testid="label">{`${l.alumno_nombre} | ${l.producto} | ${l.variante} | ${l.id}`}</p>
        ))}
      </div>
    ) : null,
}));

const makeRows = () => [
  {
    id: "00000000-0000-4000-8000-000000000101",
    tipo: "prueba",
    prueba_resultado: "pendiente",
    estado: "aprobado",
    alumno_id: "alumno-ficticio",
    producto: { name: "Jersey blanco UV manga larga" },
    variante_origen: { Talle: "XL", Color: "Blanco" },
    order_id: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    tipo: "prueba",
    prueba_resultado: "pendiente",
    estado: "aprobado",
    alumno_id: "alumno-ficticio",
    producto: { name: "Jersey blanco UV manga larga" },
    variante_origen: { Talle: "XXL", Color: "Blanco" },
    order_id: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    tipo: "prueba",
    prueba_resultado: "pendiente",
    estado: "listo_retiro",
    alumno_id: "alumno-ficticio",
    producto: { name: "Jersey blanco UV manga corta" },
    variante_origen: { Talle: "XXL", Color: "Blanco" },
    order_id: "pedido-ficticio",
  },
  {
    id: "00000000-0000-4000-8000-000000000104",
    tipo: "prueba",
    prueba_resultado: "devuelta",
    estado: "entregado",
    alumno_id: "alumno-ficticio",
    producto: { name: "Jersey blanco UV manga larga" },
    variante_origen: { Talle: "L", Color: "Blanco" },
    order_id: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000105",
    tipo: "prueba",
    prueba_resultado: "convertida_en_venta",
    estado: "entregado",
    alumno_id: "alumno-ficticio",
    producto: { name: "Jersey blanco UV manga corta" },
    variante_origen: { Talle: "XL", Color: "Blanco" },
    order_id: null,
  },
];

// Respuesta mínima del servidor: sólo id de prueba activa + nombre y apellido.
const makeNombres = () =>
  makeRows().slice(0, 3).map((r) => ({ prueba_id: r.id, nombre: "Alumno", apellido: "Ficticio" }));

let updateMock: ReturnType<typeof vi.fn>;
let updateSelect: ReturnType<typeof vi.fn>;
let loadOrder: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  loadOrder = vi.fn().mockResolvedValue({ data: makeRows(), error: null });
  updateSelect = vi.fn().mockResolvedValue({ data: [], error: null });
  updateMock = vi.fn();
  const updateQuery: any = {};
  ["eq", "or", "is", "not"].forEach((method) => {
    updateQuery[method] = vi.fn(() => updateQuery);
  });
  updateQuery.select = updateSelect;
  updateMock.mockReturnValue(updateQuery);
  mocks.from.mockReturnValue({
    select: vi.fn(() => ({ eq: vi.fn(() => ({ order: loadOrder })) })),
    update: updateMock,
  });
  mocks.rpc.mockResolvedValue({ data: makeNombres(), error: null });
  mocks.getUser.mockResolvedValue({ data: { user: { id: "usuario-ficticio" } }, error: null });
});

describe("PruebasPreparacionSection", () => {
  it("agrupa las tres prendas del alumno y abre tres etiquetas", async () => {
    render(<PruebasPreparacionSection />);
    expect(await screen.findByRole("heading", { name: "Pruebas para preparar" })).toBeInTheDocument();
    expect(screen.getByText("Alumno Ficticio")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar todas (3)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generar todas (3)" }));
    const labels = screen.getAllByTestId("label").map((el) => el.textContent || "");
    expect(labels).toHaveLength(3);
    expect(new Set(labels).size).toBe(3);
    labels.forEach((label) => expect(label).toContain("Alumno Ficticio"));
    expect(labels.some((l) => l.includes("manga larga") && l.includes("XL") && !l.includes("XXL"))).toBe(true);
    expect(labels.some((l) => l.includes("manga larga") && l.includes("XXL"))).toBe(true);
    expect(labels.some((l) => l.includes("manga corta") && l.includes("XXL"))).toBe(true);
    // Devuelta y vendida nunca generan etiqueta.
    expect(labels.some((l) => l.includes("000000000104") || l.includes("000000000105"))).toBe(false);
    expect(mocks.rpc).toHaveBeenCalledWith("deposito_pruebas_activas_nombres");
    // Rol sólo depósito: no se consulta la ficha de alumnos.
    expect(mocks.from).not.toHaveBeenCalledWith("alumnos");
    const selectArg = mocks.from.mock.results[0].value.select.mock.calls[0][0];
    expect(selectArg).not.toContain("alumnos");
  });

  it("si el servidor no devuelve nombres, igual agrupa por alumno sin inventar datos", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "No autorizado" } });
    render(<PruebasPreparacionSection />);
    expect(await screen.findByText("Alumno sin nombre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar todas (3)" })).toBeInTheDocument();
  });

  it("filtra por producto y conserva la prueba listo_retiro", async () => {
    render(<PruebasPreparacionSection search="manga corta" />);
    expect(await screen.findByRole("heading", { name: "Pruebas para preparar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar todas (1)" })).toBeInTheDocument();
    expect(screen.getByText("Listo para retirar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generar todas (3)" })).not.toBeInTheDocument();
  });

  it("marca sólo preparado_at y preparado_por, con la sesión actual", async () => {
    // La agrupación ordena por producto: manga corta aparece primero.
    const firstId = makeRows()[2].id;
    updateSelect.mockResolvedValue({
      data: [{ id: firstId, preparado_at: "2026-01-01T00:00:00Z", preparado_por: "usuario-ficticio" }],
      error: null,
    });
    render(<PruebasPreparacionSection />);
    expect(await screen.findByRole("heading", { name: "Pruebas para preparar" })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Marcar preparada" })[0]);
    await waitFor(() => expect(updateSelect).toHaveBeenCalled());
    expect(updateMock).toHaveBeenCalledWith({
      preparado_at: expect.any(String),
      preparado_por: "usuario-ficticio",
    });
    expect(await screen.findByText("Preparada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reimprimir etiqueta" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Marcar preparada" })).toHaveLength(2);
  });
});
