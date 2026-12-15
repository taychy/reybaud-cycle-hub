import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi, beforeEach, afterEach, test, expect } from "vitest";
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args), auth: { getUser: () => Promise.resolve({ data: { user: null } }) } } }));
import PublicJornada from "../PublicJornada";
const own = { first_name: "Ana", last_name: "QA", phone: "5491160026623", response: "voy" };
const status = { title: "Scott", date: "2026-11-28", capacity: 20, confirmed: 0, is_open: true, own: null };
const ok = (data: unknown) => Promise.resolve({ data, error: null });
const mount = () => render(<MemoryRouter><PublicJornada /></MemoryRouter>);
beforeEach(() => {
  rpc.mockReset(); localStorage.clear(); history.replaceState(null, "", "/scott-28-noviembre?opcion=voy");
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const fill = () => {
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Ana" } });
  fireEvent.change(screen.getByLabelText("Apellido"), { target: { value: "QA" } });
  fireEvent.change(screen.getByLabelText("WhatsApp"), { target: { value: "+54 9 11 60026623" } });
};
test("GET/query never saves; successful persistence replaces form", async () => {
  rpc.mockImplementationOnce(() => ok(status)).mockImplementationOnce(() => ok({ ...status, confirmed: 1, own }));
  mount(); const confirm = await screen.findByRole("button", { name: "Confirmar mi lugar" });
  expect(rpc.mock.calls.every(call => call[0] === "get_public_jornada")).toBe(true);
  fill(); fireEvent.click(confirm);
  await screen.findByRole("button", { name: "Modificar mi respuesta" });
  expect(screen.queryByLabelText("Nombre")).toBeNull();
  expect(rpc.mock.calls.filter(call => call[0] === "submit_public_jornada")).toHaveLength(1);
  expect(rpc.mock.calls[1][1]).toMatchObject({ p_response: "voy", p_phone: "5491160026623" });
  expect(localStorage.getItem("jornada-access:scott-28-noviembre")).toMatch(/^[a-f0-9]{64}$/);
});
test("revisit/explicit edit does not save and refreshing count preserves edit", async () => {
  rpc.mockImplementation(() => ok({ ...status, confirmed: 1, own }));
  mount(); fireEvent.click(await screen.findByRole("button", { name: "Modificar mi respuesta" }));
  fireEvent.click(screen.getByRole("radio", { name: "No voy" }));
  fireEvent(window, new Event("focus"));
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("radio", { name: "No voy" })).toHaveAttribute("aria-checked", "true");
  expect(rpc.mock.calls.every(call => call[0] === "get_public_jornada")).toBe(true);
});
test("backend refusal never displays saved state", async () => {
  rpc.mockImplementationOnce(() => ok(status)).mockImplementationOnce(() => Promise.resolve({ data: null, error: { message: "Cupos completos" } }));
  mount(); const confirm = await screen.findByRole("button", { name: "Confirmar mi lugar" }); fill(); fireEvent.click(confirm);
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Modificar mi respuesta" })).toBeNull();
  expect(screen.getByLabelText("Nombre")).toHaveValue("Ana");
});
test("full capacity blocks going, but no-voy can persist", async () => {
  rpc.mockImplementationOnce(() => ok({ ...status, confirmed: 20 })).mockImplementationOnce(() => ok({ ...status, confirmed: 20, own: { ...own, response: "no_voy" } }));
  mount(); expect(await screen.findByRole("button", { name: "Confirmar mi lugar" })).toBeDisabled();
  fill(); fireEvent.click(screen.getByRole("radio", { name: "No voy" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar que no voy" }));
  await screen.findByRole("button", { name: "Modificar mi respuesta" });
  expect(rpc.mock.calls[1][1]).toMatchObject({ p_response: "no_voy" });
});
const tech = { title: "Tecnología", date: "2026-12-19", capacity: 20, confirmed: 0, is_open: true, requires_arrival: true, own: null };
const mountTech = () => render(<MemoryRouter><PublicJornada fixedSlug="scott-19-diciembre" /></MemoryRouter>);
test("19/12: confirmar exige elegir cómo llegás y no guarda sin esa elección", async () => {
  rpc.mockImplementation(() => ok(tech));
  mountTech(); const confirm = await screen.findByRole("button", { name: "Confirmar mi lugar" }); fill(); fireEvent.click(confirm);
  expect((await screen.findByRole("alert")).textContent).toContain("Elegí cómo llegás");
  expect(rpc.mock.calls.every(call => call[0] === "get_public_jornada" && call[1].p_slug === "scott-19-diciembre")).toBe(true);
  expect(screen.queryByText(/SALE/)).toBeNull();
});
test.each([["Voy pedaleando desde Parque Sarmiento", "bici", /Regreso en bici de 12:00 a 13:00/], ["Voy en auto directo a Scott San Isidro", "auto", /sin rodada/]])("19/12: %s guarda la modalidad y los datos opcionales en su registro propio", async (label, mode, detail) => {
  rpc.mockImplementationOnce(() => ok(tech)).mockImplementationOnce(() => ok({ ...tech, confirmed: 1, own: { ...own, arrival_mode: mode, device: "Garmin · Edge 540" } }));
  mountTech(); const confirm = await screen.findByRole("button", { name: "Confirmar mi lugar" }); fill();
  fireEvent.click(screen.getByRole("radio", { name: new RegExp(label) }));
  fireEvent.click(screen.getByRole("radio", { name: "Garmin" }));
  fireEvent.change(screen.getByLabelText("Modelo (opcional)"), { target: { value: "Edge 540" } });
  fireEvent.click(confirm);
  await screen.findByRole("button", { name: "Modificar mi respuesta" });
  expect(rpc.mock.calls[1][0]).toBe("submit_public_jornada_details");
  expect(rpc.mock.calls[1][1]).toMatchObject({ p_slug: "scott-19-diciembre", p_response: "voy", p_arrival_mode: mode, p_device: "Garmin · Edge 540", p_sensors: null });
  expect(screen.getByText(detail)).toBeTruthy();
  expect(localStorage.getItem("jornada-access:scott-19-diciembre")).toMatch(/^[a-f0-9]{64}$/);
  expect(localStorage.getItem("jornada-access:scott-28-noviembre")).toBeNull();
});
test("19/12: No voy no exige modalidad", async () => {
  rpc.mockImplementationOnce(() => ok(tech)).mockImplementationOnce(() => ok({ ...tech, own: { ...own, response: "no_voy" } }));
  mountTech(); await screen.findByRole("button", { name: "Confirmar mi lugar" }); fill();
  fireEvent.click(screen.getByRole("radio", { name: "No voy" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar que no voy" }));
  await screen.findByRole("button", { name: "Modificar mi respuesta" });
  expect(rpc.mock.calls[1][1]).toMatchObject({ p_response: "no_voy", p_arrival_mode: null });
});
test("diciembre: exige forma de llegar y guarda marca, modelo y sensores", async () => {
  const dec = { ...status, date: "2026-12-19", requires_arrival: true };
  rpc.mockImplementationOnce(() => ok(dec)).mockImplementationOnce(() => ok({ ...dec, confirmed: 1, own: { ...own, arrival_mode: "auto" } }));
  render(<MemoryRouter><PublicJornada fixedSlug="scott-19-diciembre" /></MemoryRouter>);
  const confirm = await screen.findByRole("button", { name: "Confirmar mi lugar" });
  fill(); fireEvent.click(confirm);
  expect(await screen.findByRole("alert")).toHaveTextContent("Elegí cómo llegás");
  expect(rpc.mock.calls.every(call => call[0] === "get_public_jornada")).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /Voy en auto/ }));
  fireEvent.click(screen.getByRole("radio", { name: "Garmin" }));
  fireEvent.change(screen.getByLabelText("Modelo (opcional)"), { target: { value: "Edge 540" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Potencia" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Cadencia" }));
  fireEvent.click(confirm);
  await screen.findByRole("button", { name: "Modificar mi respuesta" });
  const call = rpc.mock.calls.find(c => c[0] === "submit_public_jornada_details");
  expect(call?.[1]).toMatchObject({ p_slug: "scott-19-diciembre", p_arrival_mode: "auto", p_device: "Garmin · Edge 540", p_sensors: "Cadencia, Potencia", p_setup_goal: null });
});
