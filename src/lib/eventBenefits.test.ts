import { describe, expect, it } from "vitest";
import {
  EMPTY_EVENT_BENEFIT_DRAFT, benefitAdminState, benefitsDeniedMessage, cleanDraftCodes, formatBenefitDate,
  isSafeHttpsUrl, parseMyEventBenefits, todayInArgentina, validateEventBenefitDraft, type EventBenefitDraft,
} from "./eventBenefits";

// Datos ficticios: ningún código real vive en el repositorio.
const EVENT_URL = "https://example.com/inscripcion";
const draft = (over: Partial<EventBenefitDraft> = {}): EventBenefitDraft => ({
  ...EMPTY_EVENT_BENEFIT_DRAFT, discount_label: "15% OFF", valid_from: "2027-01-01", valid_until: "2027-03-31",
  codes: [{ distance_label: "100 km", code: "FICTICIO-100" }], ...over,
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
  it("la vigencia incluye el primer y el último día", () => {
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

describe("validación del apartado Beneficios", () => {
  it("acepta un beneficio completo usando el link de la carrera", () => {
    expect(validateEventBenefitDraft(draft(), "activo", EVENT_URL)).toBeNull();
  });
  it("un borrador puede guardarse sin códigos ni link", () => {
    expect(validateEventBenefitDraft(draft({ codes: [{ distance_label: "", code: "" }] }), "borrador", null)).toBeNull();
  });
  it("no deja activar sin códigos, ni sin link https de la carrera o alternativo", () => {
    expect(validateEventBenefitDraft(draft({ codes: [{ distance_label: "", code: "  " }] }), "activo", EVENT_URL)).toMatch(/código/);
    expect(validateEventBenefitDraft(draft(), "activo", null)).toMatch(/Link de inscripción/);
    expect(validateEventBenefitDraft(draft(), "activo", "http://example.com")).toMatch(/Link de inscripción/);
    expect(validateEventBenefitDraft(draft({ registration_url_override: "https://example.com/otro" }), "activo", null)).toBeNull();
  });
  it("rechaza enlace alternativo no https, vigencia invertida, códigos repetidos o con espacios", () => {
    expect(validateEventBenefitDraft(draft({ registration_url_override: "javascript:x" }), "borrador", EVENT_URL)).toMatch(/https/);
    expect(validateEventBenefitDraft(draft({ valid_from: "2027-02-01", valid_until: "2027-01-01" }), "borrador", EVENT_URL)).toMatch(/hasta/);
    expect(validateEventBenefitDraft(draft({ codes: [{ distance_label: "100 km", code: "ABC" }, { distance_label: "100 KM", code: "abc" }] }), "borrador", EVENT_URL)).toMatch(/repetido/);
    expect(validateEventBenefitDraft(draft({ codes: [{ distance_label: "60 km", code: "" }] }), "borrador", EVENT_URL)).toMatch(/sin código/);
    expect(validateEventBenefitDraft(draft({ codes: [{ distance_label: "60 km", code: "AB C" }] }), "borrador", EVENT_URL)).toMatch(/espacios/);
  });
  it("permite el mismo código en distancias distintas y recorta espacios de los bordes", () => {
    const d = draft({ codes: [{ distance_label: " 100 km ", code: " ABC " }, { distance_label: "60 km", code: "ABC" }, { distance_label: "", code: "" }] });
    expect(validateEventBenefitDraft(d, "activo", EVENT_URL)).toBeNull();
    expect(cleanDraftCodes(d.codes)).toEqual([{ distance_label: "100 km", code: "ABC" }, { distance_label: "60 km", code: "ABC" }]);
  });
});

describe("respuesta del servidor", () => {
  it("deniega ante cualquier respuesta que no confirme el acceso", () => {
    for (const raw of [null, undefined, {}, { access: "true", benefits: [] }, { access: true }, { access: false, reason: "sin_plan_con_beneficios", benefits: [{ id: "x", event_id: "e" }] }]) {
      const r = parseMyEventBenefits(raw);
      expect(r.access).toBe(false);
      expect(r.benefits).toEqual([]);
    }
  });
  it("conserva los beneficios cuando el acceso está confirmado", () => {
    const r = parseMyEventBenefits({ access: true, reason: "ok", benefits: [{ id: "1", event_id: "e1", event_title: "X", codes: [{ code: "FICTICIO", distance_label: null }] }] });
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
