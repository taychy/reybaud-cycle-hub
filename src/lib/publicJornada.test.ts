import { describe, expect, it } from "vitest";
import { jornadaFormSchema, normalizeJornadaPhone } from "./publicJornada";
describe("public attendance validation", () => {
  it("normalizes Argentine WhatsApp formats to one identity", () => {
    expect(normalizeJornadaPhone("+54 11 6002-6623")).toBe("5491160026623");
    expect(normalizeJornadaPhone("11 6002 6623")).toBe("5491160026623");
    expect(normalizeJornadaPhone("+54 9 11 6002-6623")).toBe("5491160026623");
  });
  it("requires first name, surname and valid phone even for no-voy", () => {
    const valid = { first_name: "Ana", last_name: "QA", phone: "+54 9 11 60026623", response: "no_voy" };
    expect(jornadaFormSchema.safeParse(valid).success).toBe(true);
    expect(jornadaFormSchema.safeParse({ ...valid, last_name: " " }).success).toBe(false);
    expect(jornadaFormSchema.safeParse({ ...valid, phone: "123" }).success).toBe(false);
    expect(jornadaFormSchema.safeParse({ ...valid, phone: "abc5491160026623" }).success).toBe(false);
  });
});
import { arrivalCounts as _counts, arrivalMissing as _missing } from "./publicJornada";
import { it as _it, expect as _expect } from "vitest";
_it("la modalidad es obligatoria solo para confirmar y los conteos comparten cupo", () => {
  _expect(_missing(true, "voy", null)).toBe(true);
  _expect(_missing(true, "voy", "otra")).toBe(true);
  _expect(_missing(true, "voy", "auto")).toBe(false);
  _expect(_missing(true, "no_voy", null)).toBe(false);
  _expect(_missing(false, "voy", null)).toBe(false);
  _expect(_counts([{ response: "voy", arrival_mode: "bici" }, { response: "voy", arrival_mode: "auto" }, { response: "no_voy", arrival_mode: "auto" }, { response: "voy", arrival_mode: "bici" }])).toEqual({ bici: 2, auto: 1, total: 3 });
});
import { composeDevice as _compose, parseDevice as _parse, toggleSensor as _toggle, filterByArrival as _filter, jornadaCsv as _csv } from "./publicJornada";
_it("marca y modelo se guardan como un texto y se recuperan igual", () => {
  _expect(_compose("Garmin", "Edge 540")).toBe("Garmin · Edge 540");
  _expect(_compose("Wahoo", " ")).toBe("Wahoo");
  _expect(_compose("No tengo", "Edge")).toBe("No tengo");
  _expect(_compose("Inventada", "x")).toBe("");
  _expect(_parse("Garmin · Edge 540")).toEqual({ brand: "Garmin", model: "Edge 540" });
  _expect(_parse("Polar V650")).toEqual({ brand: "Otro", model: "Polar V650" });
  _expect(_parse(null)).toEqual({ brand: "", model: "" });
});
_it("sensores: selección múltiple y «Ninguno» excluye al resto", () => {
  let s = _toggle("", "Potencia"); s = _toggle(s, "Cadencia");
  _expect(s).toBe("Cadencia, Potencia");
  _expect(_toggle(s, "Ninguno")).toBe("Ninguno");
  _expect(_toggle("Ninguno", "Velocidad")).toBe("Velocidad");
  _expect(_toggle(s, "Potencia")).toBe("Cadencia");
});
_it("filtro por forma de llegar y exportación", () => {
  const rows = [
    { first_name: "Ana", last_name: "A", phone: "549111", response: "voy", arrival_mode: "bici", device: 'Garmin · "Edge"', sensors: "Cadencia", setup_goal: "=1+1" },
    { first_name: "Beto", last_name: "B", phone: "549222", response: "voy", arrival_mode: "auto" },
    { first_name: "Caro", last_name: "C", phone: "549333", response: "no_voy", arrival_mode: "auto" },
  ];
  _expect(_filter(rows, "todas")).toHaveLength(3);
  _expect(_filter(rows, "auto").map(r => r.first_name)).toEqual(["Beto"]);
  const csv = _csv(_filter(rows, "bici"));
  _expect(csv.split("\r\n")).toHaveLength(2);
  _expect(csv).toContain('"Pedaleando";"Garmin · ""Edge""";"Cadencia";"\'=1+1"');
});
