import { describe, expect, it } from "vitest";
import {
  VERIFIED_TEST_ALUMNO_IDS, alumnoBlockMotivo, emailBlockMotivo, isActivoAdministrativo, isPlanEfectivamenteActivo,
  isStaffFicha, isTestAlumno, operativoError, resumenActivos, resumenMotivos, tipoEnvioOf,
} from "./studentAudience";

const T = VERIFIED_TEST_ALUMNO_IDS[0];
const staffUsers = new Set(["u-coach"]);
const fichas = [
  { id: "a1", estado: "activo" },
  { id: "a2", estado: "activo" },
  { id: "a3", estado: "activo", es_staff: true },
  { id: "a4", estado: "activo", user_id: "u-coach" },
  { id: "a5", estado: "inactivo" },
  { id: "a6", estado: "inactivo", fusionada_en: "a1" },
  { id: T, estado: "activo", es_staff: true },
];

describe("alumno activo administrativo", () => {
  it("activo = ficha activa, sin fusionadas ni cuentas de prueba verificadas", () => {
    expect(fichas.filter(isActivoAdministrativo).map((a) => a.id)).toEqual(["a1", "a2", "a3", "a4"]);
  });

  it("las cuentas de prueba se reconocen solo por ID, no por nombre parecido", () => {
    expect(VERIFIED_TEST_ALUMNO_IDS).toHaveLength(3);
    expect(isTestAlumno(T)).toBe(true);
    expect(isTestAlumno("6e974711-1828-4118-9b8b-2854d806a16e")).toBe(false); // "Holi Test": no verificada
    expect(isActivoAdministrativo({ id: "otra", estado: "activo", nombre: "Test Reybaud" } as any)).toBe(true);
  });

  it("el staff se cuenta aparte pero no sale de los activos", () => {
    expect(isStaffFicha(fichas[2], staffUsers)).toBe(true);
    expect(isStaffFicha(fichas[3], staffUsers)).toBe(true);
    expect(isStaffFicha(fichas[0], staffUsers)).toBe(false);
    expect(resumenActivos(fichas, new Set(["a1", "a4"]), staffUsers)).toEqual({
      activos: 4, conPlan: 2, revisionSinPlan: 2, staff: 2, prueba: 1,
    });
  });

  it("plan activo usa la regla de suscripciones de la pantalla Alumnos", () => {
    expect(isPlanEfectivamenteActivo({ estado: "activa", fecha_fin: "2999-12-31" })).toBe(true);
    expect(isPlanEfectivamenteActivo({ estado: "pendiente_verificacion", fecha_fin: "2000-01-31" })).toBe(true);
    expect(isPlanEfectivamenteActivo({ estado: "vencida", fecha_fin: "2000-01-31" })).toBe(false);
    expect(isPlanEfectivamenteActivo({ estado: "activa", fecha_fin: "2999-12-31", cancelada_at: "2026-01-01", cancelada_motivo: "baja" })).toBe(false);
  });
});

describe("tipo de envío", () => {
  const op = { audience: ["students"], estados: ["activo"], tipo_envio: "operativo" };

  it("sin dato es comercial (campañas y versiones anteriores)", () => {
    expect(tipoEnvioOf({})).toBe("comercial");
    expect(tipoEnvioOf({ tipo_envio: "cualquiera" })).toBe("comercial");
    expect(operativoError({ audience: ["students", "marketing"], estados: ["activo", "inactivo"] }, ["p1"])).toBeNull();
    expect(operativoError({ tipo_envio: "cualquiera" })).toMatch(/no reconocido/);
  });

  it("aviso operativo: solo alumnos activos y nada comercial", () => {
    expect(operativoError(op)).toBeNull();
    expect(operativoError({ ...op, audience: ["students", "marketing"] })).toMatch(/solo para alumnos activos/);
    expect(operativoError({ ...op, audience: ["coaches"] })).toMatch(/solo para alumnos activos/);
    expect(operativoError({ ...op, estados: ["activo", "inactivo"] })).toMatch(/estado activo/);
    expect(operativoError({ ...op, estados: [] })).toMatch(/estado activo/);
    expect(operativoError({ ...op, coach_ids: ["c"] })).toMatch(/no admite contactos/);
    expect(operativoError(op, ["p1"])).toMatch(/promociones/);
    expect(operativoError({ ...op, marketing_include_opt_out: true })).toMatch(/excepciones/);
    expect(operativoError({ ...op, marketing_ignore_frequency: true })).toMatch(/excepciones/);
  });

  it("baja, rebote, queja y supresión bloquean todo envío, sin excepción", () => {
    for (const f of [{}, op, { marketing_include_opt_out: true }]) {
      expect(emailBlockMotivo(f, { suppressedReason: "unsubscribe" })).toBe("baja_expresa");
      expect(emailBlockMotivo(f, { suppressedReason: "bounce" })).toBe("rebote");
      expect(emailBlockMotivo(f, { suppressedReason: "complaint" })).toBe("queja");
      expect(emailBlockMotivo(f, { suppressedReason: "algo_nuevo" })).toBe("supresion");
      expect(emailBlockMotivo(f, { optOutExpress: true })).toBe("baja_expresa");
    }
  });

  it("falta de aceptación comercial no es una baja: frena lo comercial, no el aviso operativo", () => {
    expect(emailBlockMotivo({}, { noOptIn: true })).toBe("sin_opt_in_comercial");
    expect(emailBlockMotivo(op, { noOptIn: true })).toBeNull();
    expect(emailBlockMotivo(op, { noOptIn: true, optOutExpress: true })).toBe("baja_expresa");
    expect(emailBlockMotivo({}, {})).toBeNull();
  });

  it("ficha: prueba, fusionada, estado y filtro de plan (ante la duda, afuera)", () => {
    expect(alumnoBlockMotivo(op, { id: T, estado: "activo" }, true)).toBe("cuenta_prueba");
    expect(alumnoBlockMotivo({ estados: ["inactivo"] }, { id: "x", estado: "inactivo", fusionada_en: "y" }, null)).toBe("ficha_fusionada");
    expect(alumnoBlockMotivo(op, { id: "x", estado: "vacaciones" }, true)).toBe("fuera_de_estado");
    expect(alumnoBlockMotivo(op, { id: "x", estado: "activo", es_staff: true }, false)).toBeNull();
    expect(alumnoBlockMotivo({ ...op, plan_activo: "con_plan" }, { id: "x", estado: "activo" }, false)).toBe("sin_plan_activo");
    expect(alumnoBlockMotivo({ ...op, plan_activo: "con_plan" }, { id: "x", estado: "activo" }, null)).toBe("sin_plan_activo");
    expect(alumnoBlockMotivo({ ...op, plan_activo: "revision" }, { id: "x", estado: "activo" }, true)).toBe("con_plan_activo");
    expect(alumnoBlockMotivo({ ...op, plan_activo: "revision" }, { id: "x", estado: "activo" }, false)).toBeNull();
  });

  it("los motivos se resumen con su cantidad", () => {
    expect(resumenMotivos([{ motivo: "rebote" }, { motivo: "baja_expresa" }, { motivo: "rebote" }])).toEqual([
      { motivo: "rebote", label: "Email rebotado", count: 2 },
      { motivo: "baja_expresa", label: "Pidió la baja", count: 1 },
    ]);
  });
});
