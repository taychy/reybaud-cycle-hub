import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ClassSchedulesDialog from "./ClassSchedulesDialog";

describe("ClassSchedulesDialog", () => {
  it("muestra las tres sedes con horarios, pelotones y profes", () => {
    render(<ClassSchedulesDialog open onOpenChange={() => {}} />);

    expect(screen.getByText("Horarios de clases")).toBeInTheDocument();
    expect(screen.getByText("Horarios de diciembre · Profesores referentes")).toBeInTheDocument();

    expect(screen.getByText("KDT")).toBeInTheDocument();
    expect(screen.getByText("Parque Sarmiento")).toBeInTheDocument();
    expect(screen.getByText("Villa Nueva")).toBeInTheDocument();

    // El bloque de 08:30 se repite en Martes y en Jueves
    expect(screen.getAllByText("08:30–10:00")).toHaveLength(2);
    expect(screen.getByText("11:00–12:30")).toBeInTheDocument();
    expect(screen.getByText("G4 · Inicial")).toBeInTheDocument();
    // Villa Nueva dicta el mismo bloque martes y jueves
    expect(screen.getAllByText("Juan Da Ruos")).toHaveLength(2);
  });

  it("no pinta nada cuando está cerrado", () => {
    render(<ClassSchedulesDialog open={false} onOpenChange={() => {}} />);
    expect(screen.queryByText("KDT")).not.toBeInTheDocument();
  });

  it("el botón Cerrar avisa que hay que cerrarlo", () => {
    const onOpenChange = vi.fn();
    render(<ClassSchedulesDialog open onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
