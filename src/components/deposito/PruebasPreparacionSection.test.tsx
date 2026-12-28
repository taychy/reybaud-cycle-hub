import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PruebasPreparacionSection from "./PruebasPreparacionSection";

const mocks = vi.hoisted(() => ({ from: vi.fn(), getUser: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: mocks.from, auth: { getUser: mocks.getUser } },
}));

vi.mock("@/components/deposito/PruebaLabelsDialog", () => ({
  default: ({ open, labels }: { open: boolean; labels: unknown[] }) =>
    open ? <div data-testid="labels-dialog">{labels.length}</div> : null,
}));

const makeRows = () => [
  {
    id: "00000000-0000-4000-8000-000000000101",
    tipo: "prueba",
    prueba_resultado: "pendiente",
    estado: "aprobado",
    alumno_id: "alumno-ficticio",
    alumnos: { nombre: "Alumno", apellido: "Ficticio" },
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
    alumnos: { nombre: "Alumno", apellido: "Ficticio" },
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
    alumnos: { nombre: "Alumno", apellido: "Ficticio" },
    producto: { name: "Jersey blanco UV manga corta" },
    variante_origen: { Talle: "XXL", Color: "Blanco" },
    order_id: "pedido-ficticio",
  },
];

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
  mocks.getUser.mockResolvedValue({ data: { user: { id: "usuario-ficticio" } }, error: null });
});

describe("PruebasPreparacionSection", () => {
  it("agrupa las tres prendas del alumno y abre tres etiquetas", async () => {
    render(<PruebasPreparacionSection />);
    expect(await screen.findByRole("heading", { name: "Pruebas para preparar" })).toBeInTheDocument();
    expect(screen.getByText("Alumno Ficticio")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar todas (3)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generar todas (3)" }));
    expect(screen.getByTestId("labels-dialog")).toHaveTextContent("3");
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
