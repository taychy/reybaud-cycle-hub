import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CoachAlumnos from "./CoachAlumnos";

const db = vi.hoisted(() => ({ from: vi.fn(), in: vi.fn(), eq: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: "coach" } } } })) },
    from: db.from,
  },
}));
const groups = ["G1", "G2", "G4", "G3", "Principiante", "Aspirantes", "Personalizado"];
const students = groups.map((grupo, index) => ({
  id: String(index), grupo, nombre: `Alumno${index}`, apellido: "Prueba", email: `correo${index}@ejemplo.com`,
}));

async function openPage() {
  render(<MemoryRouter><CoachAlumnos /></MemoryRouter>);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("7 alumnos"));
}

beforeEach(() => {
  vi.clearAllMocks();
  db.from.mockImplementation((table: string) => {
    if (table === "coaches") return {
      select: () => ({ eq: vi.fn().mockReturnThis(), single: async () => ({ data: { grupos: groups } }) }),
    };
    db.eq.mockReturnValue({ order: async () => ({ data: students }) });
    db.in.mockReturnValue({ eq: db.eq });
    return { select: () => ({ in: db.in }) };
  });
});
afterEach(cleanup);

describe("Mis Alumnos del profesor", () => {
  it.each(groups)("seleccionar %s muestra únicamente su grupo real", async group => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: group }));
    expect(screen.getByRole("status")).toHaveTextContent("1 alumno");
    students.forEach(student => {
      const result = screen.queryByText(student.email);
      if (student.grupo === group) expect(result).toBeInTheDocument();
      else expect(result).not.toBeInTheDocument();
    });
  });

  it("combina grupo con nombre, apellido y email; no amplía el alcance", async () => {
    await openPage();
    expect(db.in).toHaveBeenCalledWith("grupo", groups);
    expect(db.eq).toHaveBeenCalledWith("estado", "activo");
    fireEvent.click(screen.getByRole("button", { name: "G1" }));
    const search = screen.getByRole("textbox");
    for (const value of ["ALUMNO0", "prueba", " CORREO0@EJEMPLO.COM "]) {
      fireEvent.change(search, { target: { value } });
      expect(screen.getByRole("status")).toHaveTextContent("1 alumno");
    }
    fireEvent.change(search, { target: { value: "correo1" } });
    expect(screen.getByRole("status")).toHaveTextContent("0 alumnos");
    expect(screen.queryByText(students[1].email)).not.toBeInTheDocument();
  });

  it("permite deseleccionar y volver a Todos conservando la búsqueda", async () => {
    await openPage();
    const g1 = screen.getByRole("button", { name: "G1" });
    fireEvent.click(g1);
    fireEvent.click(g1);
    expect(screen.getByRole("status")).toHaveTextContent("7 alumnos");
    fireEvent.click(g1);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "correo1" } });
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    expect(screen.getByRole("status")).toHaveTextContent("1 alumno");
    expect(screen.getByText(students[1].email)).toBeInTheDocument();
  });

  it("normaliza mayúsculas y espacios usando el mismo grupo de la etiqueta", async () => {
    const original = students[0].grupo;
    students[0].grupo = " g1 ";
    try {
      await openPage();
      fireEvent.click(screen.getByRole("button", { name: "G1" }));
      expect(screen.getByRole("status")).toHaveTextContent("1 alumno");
      expect(screen.getByText(students[0].email)).toBeInTheDocument();
    } finally { students[0].grupo = original; }
  });
});
it("consulta solo al abrir y permite llamar al contacto alternativo", async () => {
  await openPage();
  const eq = vi.fn().mockReturnThis();
  const select = vi.fn(() => ({ eq, abortSignal: vi.fn().mockReturnThis(), maybeSingle: async () => ({
    data: { contacto_emergencia_telefono_2: "+54 (11) 5555-0000" },
  }) }));
  db.from.mockReturnValueOnce({ select });
  fireEvent.click(screen.getByRole("button", {name:"Emergencia de Alumno0 Prueba"}));
  expect(await screen.findByRole("link")).toHaveAttribute("href", "tel:+541155550000");
  expect(eq).toHaveBeenCalledWith("id", "0");
  expect(eq).toHaveBeenCalledWith("grupo", "G1");
  expect(eq).toHaveBeenCalledWith("estado", "activo");
});

it("permite reintentar sin mostrar datos si la ficha falta", async () => {
  await openPage();
  for (const data of [null, { contacto_emergencia_telefono: "123" }]) {
    db.from.mockReturnValueOnce({select: () => ({
      eq: vi.fn().mockReturnThis(), abortSignal: vi.fn().mockReturnThis(), maybeSingle: async () => ({data}),
    })});
  }
  fireEvent.click(screen.getByRole("button", {name:"Emergencia de Alumno0 Prueba"}));
  fireEvent.click(await screen.findByText("Reintentar"));
  expect(await screen.findByText(/Sin teléfono de emergencia/)).toBeVisible();
  expect(screen.queryByRole("link")).toBeNull();
});
