import { describe, expect, it } from "vitest";
import {
  OPEN_ENDED_UNTIL, isOpenEndedBenefit,
  formatTokenCode, formatTokenRemaining, normalizeTokenCode, tokenVerifyUrl,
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
      expect(isSafeHttpsUrl(bad)).toBe(false);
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

describe("beneficio con token de alumno activo", () => {
  it("se puede activar sin códigos ni enlace de inscripción, pero exige título y vigencia", () => {
    const d: EventBenefitDraft = { discount_label: "Comercio Ficticio", conditions: "", valid_from: "2027-01-01", valid_until: "2027-01-31", registration_url_override: "", status: "borrador", access_mode: "token_alumno", codes: [{ distance_label: "", code: "" }] };
    expect(validateEventBenefitDraft(d, "activo", null)).toBeNull();
    expect(validateEventBenefitDraft({ ...d, valid_from: "" }, "activo", null)).toMatch(/vigencia/);
    expect(validateEventBenefitDraft({ ...d, access_mode: "codigo" }, "activo", null)).toMatch(/código/);
  });
  it("la respuesta del servidor nunca trae códigos en un beneficio con token", () => {
    const r = parseMyEventBenefits({ access: true, reason: "ok", benefits: [{ id: "b", event_id: "e", access_mode: "token_alumno", codes: [{ code: "X" }] }, { id: "c", event_id: "e2", codes: [{ code: "Y" }] }] });
    expect(r.benefits[0]).toMatchObject({ access_mode: "token_alumno", codes: [] });
    expect(r.benefits[1]).toMatchObject({ access_mode: "codigo", codes: [{ code: "Y" }] });
  });
  it("formato del código, enlace del QR y tiempo restante", () => {
    expect(normalizeTokenCode(" abcde-fgh23 ")).toBe("ABCDEFGH23");
    expect(formatTokenCode("abcdefgh23")).toBe("ABCDE-FGH23");
    expect(tokenVerifyUrl("https://example.com/", "ABCDE-FGH23")).toBe("https://example.com/verificar-alumno#ABCDEFGH23");
    expect(formatTokenRemaining(600_000)).toBe("10:00");
    expect(formatTokenRemaining(59_001)).toBe("1:00");
    expect(formatTokenRemaining(-5)).toBe("0:00");
  });
});

describe("beneficio sin vencimiento", () => {
  it("el tope técnico se reconoce, sigue vigente después de la carrera y cualquier otra fecha es una fecha real", () => {
    expect(isOpenEndedBenefit(OPEN_ENDED_UNTIL)).toBe(true);
    expect(isOpenEndedBenefit("2027-03-14")).toBe(false);
    expect(isOpenEndedBenefit(null)).toBe(false);
    expect(benefitAdminState({ status: "activo", valid_from: "2026-12-16", valid_until: OPEN_ENDED_UNTIL }, "2027-03-15")).toBe("vigente");
    expect(benefitAdminState({ status: "activo", valid_from: "2026-12-16", valid_until: OPEN_ENDED_UNTIL }, "2031-01-01")).toBe("vigente");
  });
});

describe("Una sola tarjeta por carrera", () => {
  const group = { event_id: "e", status: "activo", paid_per_block: 9, spots_per_block: 1,
    reported: 8, validated: 7, can_participate: true };
  const benefit = { id: "e", event_id: "e", access_mode: "grupo", group, codes: [{ code: "FICTICIO" }] };
  it("admite equipo sin código, preserva los códigos coexistentes y limita el modo administrador", () => {
    const read = (reason: string) => parseMyEventBenefits({ access: true, reason, benefits: [benefit, { ...benefit, access_mode: "codigo" }] }).benefits;
    expect(read("ok")[0]).toMatchObject({ access_mode: "grupo", codes: [], group });
    expect(read("ok")[1].codes[0].code).toBe("FICTICIO");
    expect(read("admin")[0].group.can_participate).toBe(false);
  });
  it("oculta reglas de otra carrera, inválidas o en borrador", () => {
    const benefits = [{ event_id: "otra" }, { paid_per_block: 0 }, { validated: 9 }, { status: "borrador" }]
      .map(patch => ({ ...benefit, group: { ...group, ...patch } }));
    expect(parseMyEventBenefits({ access: true, reason: "ok", benefits }).benefits).toEqual([]);
  });
});
