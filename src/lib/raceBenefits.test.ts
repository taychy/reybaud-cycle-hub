import { describe, expect, it } from "vitest";
import {
  EMPTY_BENEFIT_DRAFT, benefitAdminState, benefitsDeniedMessage, cleanDraftCodes, formatBenefitDate,
  isSafeHttpsUrl, parseMyRaceBenefits, todayInArgentina, validateBenefitDraft, type RaceBenefitDraft,
} from "./raceBenefits";

// Datos ficticios: ningún código real vive en el repositorio.
const draft = (over: Partial<RaceBenefitDraft> = {}): RaceBenefitDraft => ({
  ...EMPTY_BENEFIT_DRAFT, race_name: "Gran Fondo Ficticio", discount_label: "15% OFF", valid_from: "2027-01-01", valid_until: "2027-03-31",
  registration_url: "https://example.com/inscripcion", codes: [{ distance_label: "100 km", code: "FICTICIO-100" }], ...over,
});

describe("enlaces de inscripción", () => {
  it("solo acepta https", () => {
    expect(isSafeHttpsUrl("https://example.com/a")).toBe(true);
    for (const bad of ["http://example.com", "javascript:alert(1)", "data:text/html,x", "//example.com", "example.com", "https://exa mple.com", "", null, undefined]) {
      expect(isSafeHttpsUrl(bad as any)).toBe(false);
    }
  });
});

describe("vigencia en Argentina", () => {
  it("usa el día de Argentina aunque en UTC ya sea el día siguiente", () => {
    expect(todayInArgentina(new Date("2027-03-01T02:30:00Z"))).toBe("2027-02-28");
    expect(todayInArgentina(new Date("2027-03-01T03:00:00Z"))).toBe("2027-03-01");
  });
  it("clasifica borrador, programado, vigente (incluye ambos extremos) y vencido", () => {
    const b = { status: "activo", valid_from: "2027-01-10", valid_until: "2027-01-20" };
    expect(benefitAdminState({ ...b, status: "borrador" }, "2027-01-15")).toBe("borrador");
    expect(benefitAdminState(b, "2027-01-09")).toBe("programado");
    expect(benefitAdminState(b, "2027-01-10")).toBe("vigente");
    expect(benefitAdminState(b, "2027-01-20")).toBe("vigente");
    expect(benefitAdminState(b, "2027-01-21")).toBe("vencido");
  });
  it("muestra la fecha literal sin correr el día", () => {
    expect(formatBenefitDate("2027-01-01")).toBe("01/01/2027");
    expect(formatBenefitDate("no-fecha")).toBe("");
  });
});

describe("validación del formulario de administración", () => {
  it("acepta un beneficio completo", () => {
    expect(validateBenefitDraft(draft(), "activo")).toBeNull();
  });
  it("un borrador puede guardarse sin enlace ni códigos", () => {
    expect(validateBenefitDraft(draft({ registration_url: "", codes: [{ distance_label: "", code: "" }] }), "borrador")).toBeNull();
  });
  it("no deja activar sin enlace o sin códigos", () => {
    expect(validateBenefitDraft(draft({ registration_url: "" }), "activo")).toMatch(/enlace/);
    expect(validateBenefitDraft(draft({ codes: [{ distance_label: "", code: "  " }] }), "activo")).toMatch(/código/);
  });
  it("rechaza enlaces que no son https, vigencia invertida y códigos repetidos", () => {
    expect(validateBenefitDraft(draft({ registration_url: "http://example.com" }), "borrador")).toMatch(/https/);
    expect(validateBenefitDraft(draft({ image_url: "javascript:x" }), "borrador")).toMatch(/https/);
    expect(validateBenefitDraft(draft({ valid_from: "2027-02-01", valid_until: "2027-01-01" }), "borrador")).toMatch(/hasta/);
    expect(validateBenefitDraft(draft({ codes: [{ distance_label: "100 km", code: "ABC" }, { distance_label: "100 KM", code: "abc" }] }), "borrador")).toMatch(/repetido/);
    expect(validateBenefitDraft(draft({ codes: [{ distance_label: "60 km", code: "" }] }), "borrador")).toMatch(/sin código/);
  });
  it("permite el mismo código en distancias distintas y recorta espacios", () => {
    const d = draft({ codes: [{ distance_label: " 100 km ", code: " ABC " }, { distance_label: "60 km", code: "ABC" }, { distance_label: "", code: "" }] });
    expect(validateBenefitDraft(d, "activo")).toBeNull();
    expect(cleanDraftCodes(d.codes)).toEqual([{ distance_label: "100 km", code: "ABC" }, { distance_label: "60 km", code: "ABC" }]);
  });
});

describe("respuesta del servidor", () => {
  it("deniega ante cualquier respuesta que no confirme el acceso", () => {
    for (const raw of [null, undefined, {}, { access: "true", benefits: [] }, { access: true }, { access: false, reason: "sin_plan_con_beneficios", benefits: [{ id: "x" }] }]) {
      const r = parseMyRaceBenefits(raw);
      expect(r.access).toBe(false);
      expect(r.benefits).toEqual([]);
    }
  });
  it("conserva los beneficios cuando el acceso está confirmado", () => {
    const r = parseMyRaceBenefits({ access: true, reason: "ok", benefits: [{ id: "1", race_name: "X", codes: [{ code: "FICTICIO", distance_label: null }] }] });
    expect(r.access).toBe(true);
    expect(r.benefits[0].codes[0].code).toBe("FICTICIO");
  });
  it("el mensaje de denegación nunca menciona deuda ni pagos", () => {
    for (const reason of ["sin_plan_con_beneficios", "suspendido", "ficha_no_activa", "sin_ficha", "otro"]) {
      const m = benefitsDeniedMessage(reason);
      expect(`${m.title} ${m.body}`).not.toMatch(/deuda|pago|impag|suspend/i);
    }
  });
});
