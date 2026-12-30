import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearReuseSubId,
  closeOrphanPendingSubs,
  setReuseSubId,
  tryReuseExistingSubscription,
} from "./paymentReuseSub";

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: db }));
vi.mock("@/lib/businessTime", async (importOriginal) => ({
  ...await importOriginal<typeof import("./businessTime")>(),
  businessToday: () => "2026-12-29",
}));

const alumno = "10000000-0000-4000-8000-000000000001";
const plan = "20000000-0000-4000-8000-000000000002";
const cuota = "30000000-0000-4000-8000-000000000003";
const otra = "40000000-0000-4000-8000-000000000004";
const quote = {
  ok: true, paid: false, id: cuota, plan_id: plan,
  fecha_inicio: "2027-01-01", fecha_fin: "2027-01-31",
  precio_base: 80000, precio_final: 80000, descuento_id: null,
};
const update = { estado: "pendiente" as const, fecha_inicio: quote.fecha_inicio, precio_final: quote.precio_final };
const reuse = () => tryReuseExistingSubscription(alumno, plan, update);

beforeEach(() => vi.resetAllMocks());
afterEach(() => clearReuseSubId());

describe("Reutilización de la cuota elegida", () => {
  it("cotiza por titular, plan, id y fecha y solo acepta el UUID devuelto por la RPC", async () => {
    setReuseSubId(cuota);
    db.rpc.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: cuota });
    await expect(reuse()).resolves.toEqual({ id: cuota });
    expect(db.rpc).toHaveBeenNthCalledWith(1, "get_pending_subscription_checkout", {
      p_alumno_id: alumno, p_plan_id: plan, p_sub_id: cuota, p_fecha_inicio: "2027-01-01",
    });
    expect(db.rpc).toHaveBeenNthCalledWith(2, "reuse_pending_subscription", expect.objectContaining({
      p_alumno_id: alumno, p_plan_id: plan, p_sub_id: cuota, p_precio_final: 80000,
    }));
  });

  it.each([
    null, { ...quote, id: otra }, { ...quote, plan_id: otra }, { ...quote, fecha_inicio: "2027-02-01" },
    { ...quote, precio_final: 94000 }, { ...quote, paid: true },
  ])("frena si la cuota elegida falta o cambió (%#)", async (data) => {
    setReuseSubId(cuota);
    db.rpc.mockResolvedValueOnce({ data });
    await expect(reuse()).rejects.toThrow();
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });

  it("un titular rechazado no habilita una nueva alta", async () => {
    setReuseSubId(cuota);
    db.rpc.mockResolvedValueOnce({ error: { message: "No autorizado" } });
    await expect(reuse()).rejects.toThrow("No autorizado");
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });

  it("no reanuda una cuota sin la fecha elegida", async () => {
    setReuseSubId(cuota);
    await expect(tryReuseExistingSubscription(alumno, plan, { estado: "pendiente" })).rejects.toThrow();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("si otra pestaña cambia el id durante la consulta, frena antes de reutilizar", async () => {
    setReuseSubId(cuota);
    db.rpc.mockImplementationOnce(async () => { setReuseSubId(otra); return { data: quote }; });
    await expect(reuse()).rejects.toThrow();
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });

  it("no acepta un UUID de respuesta distinto", async () => {
    db.rpc.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: otra });
    await expect(reuse()).rejects.toThrow();
  });

  it("sin selección permite alta solo si no se encuentra una cuota de ese período", async () => {
    db.rpc.mockResolvedValueOnce({ data: null });
    await expect(reuse()).resolves.toBeNull();
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });

  it("respeta un programa con fechas propias y pago manual", async () => {
    const programa = { ...quote, fecha_inicio: "2027-02-12", fecha_fin: "2027-04-17" };
    setReuseSubId(cuota);
    db.rpc.mockResolvedValueOnce({ data: programa }).mockResolvedValueOnce({ data: cuota });
    await expect(tryReuseExistingSubscription(alumno, plan, {
      ...update, estado: "pendiente_verificacion", fecha_inicio: programa.fecha_inicio,
    })).resolves.toEqual({ id: cuota });
  });
});

const tipoPlan = { categoria: "grupal", tipo: "suscripcion", tipo_consumo: "mensual", frecuencia: "mensual", es_programa_cerrado: false };
const paid = {
  id: cuota, alumno_id: alumno, plan_id: plan, estado: "activa", planes: tipoPlan,
  fecha_inicio: "2026-12-01", fecha_fin: "2026-12-31", cancelada_at: null,
  pago_confirmado_at: null, mp_status: "approved",
};
const renewal = {
  ...paid, id: otra, plan_id: "anterior", estado: "pendiente", origen_registro: "renovacion_pendiente",
  mp_status: null, mp_payment_id: null, mp_preference_id: null, mp_preapproval_id: null,
  auto_cobro_activo: false, updated_at: "2026-12-01T08:00:00Z",
};
const close = () => closeOrphanPendingSubs(alumno, plan, cuota);

// Aplica los filtros a datos sintéticos, incluida la selección de filas de cada UPDATE.
function mockRows(rows: Record<string, unknown>[], failRead = 0) {
  const writes: unknown[] = [];
  db.from.mockImplementation(() => {
    let filtered = rows;
    const query = {
      select: () => query,
      update: () => { writing = true; return query; },
      eq: (key: string, value: unknown) => filter(key, value, true),
      is: (key: string, value: unknown) => filter(key, value, true),
      neq: (key: string, value: unknown) => filter(key, value, false),
      maybeSingle: async () => ({ data: filtered[0] ?? null, error: failRead === 1 }),
      then: (resolve: (v: unknown) => void) => {
        if (writing) writes.push(...filtered.map((r) => r.id));
        resolve({ data: filtered, error: !writing && failRead === 2 });
      },
    };
    let writing = false;
    function filter(key: string, value: unknown, equal: boolean) {
      filtered = filtered.filter((r) => {
        const actual = key.split(".").reduce<unknown>((o, part) => (o as Record<string, unknown>)[part], r);
        return (actual === value) === equal;
      });
      return query;
    }
    return query;
  });
  db.rpc.mockResolvedValue({ data: [{ suscripcion_id: otra, saldo: 80000, importe: 80000 }] });
  return writes;
}

describe("Renovaciones reemplazadas", () => {
  it("solo cierra la renovación sin pagos del mes actual y la misma actividad", async () => {
    const writes = mockRows([
      paid, renewal,
      { ...renewal, id: "nov", fecha_inicio: "2026-11-01", fecha_fin: "2026-11-30" },
      { ...renewal, id: "ene", fecha_inicio: "2027-01-01", fecha_fin: "2027-01-31" },
      { ...renewal, id: "pista", planes: { ...tipoPlan, categoria: "pista" } },
      { ...renewal, id: "curso", planes: { ...tipoPlan, tipo: "programa" } },
      { ...renewal, id: "otra persona", alumno_id: "otro" },
      { ...renewal, id: "en curso", mp_preference_id: "MP" },
      { ...renewal, id: "cargada", origen_registro: "cargado_admin" },
    ]);
    await close();
    expect(writes).toEqual([otra]);
  });

  it.each([
    { fecha_inicio: null }, { fecha_inicio: "2027-01-01", fecha_fin: "2027-01-31" },
    { estado: "pendiente", mp_status: null }, { estado: "pendiente_verificacion", mp_status: null },
    { planes: { ...tipoPlan, tipo: "programa" } }, { planes: { ...tipoPlan, tipo_consumo: "bono" } },
  ])("no toca pendientes si el reemplazo no corresponde (%#)", async (changes) => {
    const writes = mockRows([{ ...paid, ...changes }, renewal]);
    await close();
    expect(writes).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it.each([1, 2])("no cierra nada si falla la lectura %i", async (failRead) => {
    const writes = mockRows([paid, renewal], failRead);
    await close();
    expect(writes).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it.each([null, 35000])("conserva una cuota con saldo desconocido o parcial (%s)", async (saldo) => {
    const writes = mockRows([paid, renewal]);
    db.rpc.mockResolvedValueOnce(saldo === null
      ? { error: { message: "Sin dato" } }
      : { data: [{ suscripcion_id: otra, saldo, importe: 80000 }] });
    await close();
    expect(writes).toEqual([]);
  });
});
