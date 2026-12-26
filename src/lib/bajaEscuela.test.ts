import { describe, expect, it } from "vitest";
import { bajaAvisoAlumno, bajaProgramada, bajaResultadoAdmin } from "./bajaEscuela";
import { resolvePortalAction } from "./portalPagos";
import {
  autocobroBloqueadoPorBaja, cancelPreapprovalAtMp, incidenciaMpKey, registrarIncidenciaMp,
} from "../../supabase/functions/_shared/baja-guard";
import { buildBajaEmail } from "../../supabase/functions/process-baja-confirmacion/mail";

describe("baja de la escuela con cobertura paga", () => {
  const prog = { estado: "programada", cobertura_hasta: "2026-12-31", efectiva_desde: "2027-01-01" };
  it("lee las fechas literales de una baja programada", () => {
    expect(bajaProgramada(prog)).toEqual({ hasta: "31/12/26", desde: "01/01/27" });
    expect(bajaProgramada({ estado: "confirmada", cobertura_hasta: "2026-12-31", efectiva_desde: "2027-01-01" })).toBeNull();
    expect(bajaProgramada({ estado: "programada" })).toBeNull();
    expect(bajaProgramada(null)).toBeNull();
  });
  it("administración no ve una baja efectiva antes de tiempo", () => {
    expect(bajaResultadoAdmin(prog)).toContain("hasta el 31/12/26 inclusive");
    expect(bajaResultadoAdmin(prog)).not.toContain("inactivo");
    expect(bajaResultadoAdmin({ estado: "confirmada" })).toContain("inactivo");
  });
  it("el mail de baja programada da las dos fechas y no la anuncia como efectiva", () => {
    const m = buildBajaEmail({ nombre: "Ana", programada: { hasta: "2026-12-31", desde: "2027-01-01" } });
    expect(m.subject).toBe("Tu baja quedó aprobada");
    expect(m.html).toContain("hasta el 31/12/2026 inclusive");
    expect(m.html).toContain("01/01/2027");
    expect(m.html).not.toContain("ya está procesada");
    expect(m.label).toBe("baja_programada");
  });
  it("el mail de baja inmediata no inventa fechas", () => {
    const m = buildBajaEmail({ nombre: null, programada: null });
    expect(m.subject).toBe("Tu baja fue procesada");
    expect(m.html).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(m.label).toBe("baja_confirmada");
  });
  it("administración no ve «inactivo» si no se pudo leer el resultado", () => {
    expect(bajaResultadoAdmin(null)).not.toContain("inactivo");
    expect(bajaResultadoAdmin({ estado: "sin_confirmar" })).toContain("No pudimos leer");
  });
  it("el mail no asegura la cancelación en Mercado Pago si no hubo confirmación", () => {
    const m = buildBajaEmail({ nombre: "Ana", programada: { hasta: "2026-12-31", desde: "2027-01-01" }, mpPendiente: true });
    expect(m.html).not.toContain("No se van a generar renovaciones ni nuevos cobros");
    expect(m.html).toContain("Estamos terminando de cancelar el débito automático");
    expect(buildBajaEmail({ nombre: null, programada: null }).html).toContain("No se van a generar renovaciones ni nuevos cobros");
  });
});

describe("baja aprobada: enlaces de mails anteriores", () => {
  const ctx = { hasManageablePlan: true, onPausa: false, pendingCount: 1, bajaProgramada: { hasta: "31/12/26", desde: "01/01/27" } };
  it("no ofrece renovar, cambiar, pausar ni pedir otra baja; muestra las fechas", () => {
    for (const a of ["gestionar", "cambiar-plan", "pausa", "baja"] as const) {
      const step = resolvePortalAction(a, ctx);
      expect(step).toMatchObject({ kind: "notice", offerPlans: false, title: bajaAvisoAlumno(ctx.bajaProgramada).title });
      expect((step as { body: string }).body).toContain("31/12/26");
      expect((step as { body: string }).body).toContain("01/01/27");
    }
  });
  it("la deuda real se conserva: «pagar» sigue llevando al pendiente", () => {
    expect(resolvePortalAction("pagar", { ...ctx, subRequested: true, subFound: true }).kind).toBe("show-pending");
  });
  it("sin baja aprobada los enlaces funcionan como siempre", () => {
    expect(resolvePortalAction("baja", { ...ctx, bajaProgramada: null }).kind).toBe("open-baja");
    expect(resolvePortalAction("cambiar-plan", { ...ctx, bajaProgramada: null }).kind).toBe("open-change-plan");
  });
});

describe("cancelación en Mercado Pago sin falso éxito", () => {
  const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const fetchSeq = (...steps: Array<() => Promise<Response>>) => {
    const calls: string[] = [];
    const impl = ((_: unknown, init?: RequestInit) => { calls.push(init?.method ?? "GET"); return steps[calls.length - 1](); }) as typeof fetch;
    return { impl, calls };
  };
  it("200 con estado cancelled: confirmada con una sola llamada", async () => {
    const f = fetchSeq(async () => res(200, { status: "cancelled" }));
    expect(await cancelPreapprovalAtMp("pre-1", "tok", f.impl)).toEqual({ confirmed: true });
    expect(f.calls).toEqual(["PUT"]);
  });
  it("error HTTP y la autorización sigue activa: no confirmada", async () => {
    const f = fetchSeq(async () => res(500, { message: "x" }), async () => res(200, { status: "authorized" }));
    expect(await cancelPreapprovalAtMp("pre-1", "tok", f.impl)).toEqual({ confirmed: false, reason: "http_500" });
    expect(f.calls).toEqual(["PUT", "GET"]);
  });
  it("200 sin confirmación de estado: no confirmada", async () => {
    const f = fetchSeq(async () => res(200, {}), async () => res(404, {}));
    expect((await cancelPreapprovalAtMp("pre-1", "tok", f.impl)).confirmed).toBe(false);
  });
  it("error al cancelar pero ya estaba cancelada: confirmada por lectura, sin repetir la cancelación", async () => {
    const f = fetchSeq(async () => res(400, {}), async () => res(200, { status: "cancelled" }));
    expect(await cancelPreapprovalAtMp("pre-1", "tok", f.impl)).toEqual({ confirmed: true });
    expect(f.calls.filter((m) => m === "PUT")).toHaveLength(1);
  });
  it("timeout: no confirmada y nunca lanza", async () => {
    const timeout = () => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" }));
    const f = fetchSeq(timeout, timeout);
    expect(await cancelPreapprovalAtMp("pre-1", "tok", f.impl, 5)).toEqual({ confirmed: false, reason: "timeout" });
  });

  // Base simulada mínima: tareas con clave única y bajas_solicitudes.
  const fakeDb = (opts: { programada?: boolean; failRead?: boolean } = {}) => {
    const tareas: Array<Record<string, unknown>> = [];
    const db = {
      tareas,
      from(table: string) {
        const filters: Record<string, unknown> = {};
        let patch: Record<string, unknown> | null = null;
        const q: Record<string, unknown> = {
          select: () => q,
          eq: (k: string, v: unknown) => { filters[k] = v; return q; },
          limit: () => q,
          maybeSingle: async () => ({ data: { nombre: "Ana", apellido: "Prueba" }, error: null }),
          upsert: async (row: Record<string, unknown>) => {
            if (!tareas.some((t) => t.dedupe_key === row.dedupe_key)) tareas.push({ estado: "pendiente", ...row });
            return { error: null };
          },
          update: (p: Record<string, unknown>) => { patch = p; return q; },
          then: (resolve: (v: unknown) => void) => {
            if (table === "bajas_solicitudes") {
              return resolve(opts.failRead ? { data: null, error: { message: "x" } } : { data: opts.programada ? [{ id: "b" }] : [], error: null });
            }
            if (patch) tareas.filter((t) => Object.entries(filters).every(([k, v]) => t[k] === v)).forEach((t) => Object.assign(t, patch));
            return resolve({ data: null, error: null });
          },
        };
        return q;
      },
    };
    return db;
  };
  it("una sola incidencia por autorización aunque fallen las dos vías de baja; si estaba cerrada se reabre", async () => {
    const db = fakeDb();
    const input = { preapprovalId: "pre-1", suscripcionId: "s1", alumnoId: "a1", motivo: "timeout" };
    expect(await registrarIncidenciaMp(db, input)).toBe(true);
    expect(await registrarIncidenciaMp(db, input)).toBe(true);
    expect(db.tareas).toHaveLength(1);
    expect(db.tareas[0]).toMatchObject({ dedupe_key: incidenciaMpKey("pre-1"), rol_destino: "admin", estado: "pendiente" });
    expect(String(db.tareas[0].titulo)).toContain("Ana Prueba");
    db.tareas[0].estado = "hecha";
    await registrarIncidenciaMp(db, input);
    expect(db.tareas).toHaveLength(1);
    expect(db.tareas[0].estado).toBe("pendiente");
  });
  it("renovación y avisos tardíos: bloqueados con baja aprobada, libres en un alta posterior", async () => {
    expect((await autocobroBloqueadoPorBaja(fakeDb({ programada: true }), "a1")).reason).toBe("baja_programada");
    expect((await autocobroBloqueadoPorBaja(fakeDb(), "a1", { cancelada_at: "2027-01-01", cancelada_motivo: "Baja del alumno — economico" })).reason).toBe("plan_dado_de_baja");
    expect((await autocobroBloqueadoPorBaja(fakeDb({ failRead: true }), "a1")).blocked).toBe(true);
    // Plan nuevo después de la baja, o plan cancelado por otro motivo: no se bloquea.
    expect((await autocobroBloqueadoPorBaja(fakeDb(), "a1", { cancelada_at: null })).blocked).toBe(false);
    expect((await autocobroBloqueadoPorBaja(fakeDb(), "a1", { cancelada_at: "2026-11-01", cancelada_motivo: "Cancelada por el alumno" })).blocked).toBe(false);
  });
});
