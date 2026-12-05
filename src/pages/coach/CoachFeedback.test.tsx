import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CoachFeedback from "./CoachFeedback";

const db = vi.hoisted(() => ({ from: vi.fn(), in: vi.fn(), eq: vi.fn(), insert: vi.fn(), invoke: vi.fn(), toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: db.toast }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getSession: async () => ({ data: { session: { user: { id: "coach-user" } } } }) },
  from: db.from, functions: { invoke: db.invoke },
} }));
const groups = ["G1", "G2", "G4", "G3", "Principiante", "Aspirantes", "Personalizado"];
const students = groups.map((grupo, index) => ({
  id: `student-${index}`, grupo, nombre: `Alumno${index}`, apellido: "Apellido", email: `correo${index}@ejemplo.com`,
}));
beforeEach(() => {
  vi.clearAllMocks();
  db.insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "feedback-test" }, error: null }) }) });
  db.invoke.mockResolvedValue({ data: {} });
  db.from.mockImplementation((table: string) => {
    if (table === "coaches") return { select: () => ({
      eq: () => ({ single: async () => ({ data: { id: "coach-id", grupos: groups } }) }),
      neq: () => ({ order: async () => ({ data: [] }) }),
    }) };
    if (table === "feedback_coach") return { insert: db.insert };
    db.eq.mockReturnValue({ order: async () => ({ data: students }) });
    db.in.mockReturnValue({ eq: db.eq });
    return { select: () => ({ in: db.in }) };
  });
});
afterEach(cleanup);
async function openPage() {
  render(<MemoryRouter><CoachFeedback /></MemoryRouter>);
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Alumno" })).toBeInTheDocument());
}

describe("Selector real de Feedback del profesor", () => {
  it.each(groups)("%s muestra únicamente alumnos de ese grupo", async group => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: group }));
    const selector = screen.getByRole("combobox", { name: "Alumno" }) as HTMLSelectElement;
    expect(Array.from(selector.options).map(o => o.value)).toEqual(["", students.find(s => s.grupo === group)?.id]);
    expect(selector.value).toBe("");
    expect(screen.getByRole("status")).toHaveTextContent("1 alumno");
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("combina grupo y nombre/email manteniendo el alcance original", async () => {
    await openPage();
    expect(db.in).toHaveBeenCalledWith("grupo", groups);
    expect(db.eq).toHaveBeenCalledWith("estado", "activo");
    fireEvent.click(screen.getByRole("button", { name: "G1" }));
    const search = screen.getByRole("textbox", { name: "Buscar alumno por nombre o email" });
    for (const value of ["ALUMNO0", "apellido", " CORREO0@EJEMPLO.COM "]) {
      fireEvent.change(search, { target: { value } });
      expect(screen.getByRole("status")).toHaveTextContent("1 alumno");
    }
    fireEvent.change(search, { target: { value: "correo1" } });
    expect(screen.getByRole("combobox", { name: "Alumno" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("0 alumnos");
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("cambiar filtro elimina destinatario oculto, no elige otro y exige elección explícita", async () => {
    await openPage();
    const selector = screen.getByRole("combobox", { name: "Alumno" });
    fireEvent.click(screen.getByRole("button", { name: "G1" }));
    fireEvent.change(selector, { target: { value: "student-0" } });
    fireEvent.change(screen.getByPlaceholderText("Escribí tu observación sobre el alumno..."), { target: { value: "Comentario privado de prueba" } });
    fireEvent.click(screen.getByRole("button", { name: "G2" }));
    expect(selector).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Enviar feedback" }));
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.invoke).not.toHaveBeenCalled();
    fireEvent.change(selector, { target: { value: "student-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar feedback" }));
    await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("notify-coach-feedback", { body: { feedback_id: "feedback-test" } }));
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ alumno_id: "student-1", coach_id: "coach-id", comentario: "Comentario privado de prueba", tipo: "general", origen: "directo" }));
    expect(selector).toHaveValue("");
  });
  it("búsqueda excluyente limpia elección y Todos/deselección no recuperan destinatario oculto", async () => {
    await openPage();
    const selector = screen.getByRole("combobox", { name: "Alumno" });
    fireEvent.change(selector, { target: { value: "student-0" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar alumno por nombre o email" }), { target: { value: "correo1" } });
    expect(selector).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "G2" }));
    fireEvent.click(screen.getByRole("button", { name: "G2" }));
    expect(screen.getByRole("status")).toHaveTextContent("1 alumno");
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    expect(selector).toHaveValue("");
    expect(db.insert).not.toHaveBeenCalled();
  });
});