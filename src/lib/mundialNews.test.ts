import { describe, it, expect } from "vitest";
import { MUNDIAL_SEED_NEWS, publicMundialNews, pickFeatured, isMundialFilter, formatNewsDate, isSafeHttpUrl } from "./mundialNews";
import { validateMundialDraft } from "@/components/admin/MundialNewsAdmin";

describe("mundialNews", () => {
  it("ordena más reciente primero y oculta borradores/borradas", () => {
    const items = [...MUNDIAL_SEED_NEWS, { ...MUNDIAL_SEED_NEWS[0], id: "d", status: "borrador" as const, published_on: "2027-01-01" }, { ...MUNDIAL_SEED_NEWS[0], id: "x", deleted_at: "2026-12-01", published_on: "2027-01-02" }];
    const list = publicMundialNews(items);
    expect(list.map((n) => n.id)).not.toContain("d");
    expect(list.map((n) => n.id)).not.toContain("x");
    expect(list[0].published_on).toBe("2026-12-01");
  });
  it("filtra por categoría", () => {
    expect(publicMundialNews(MUNDIAL_SEED_NEWS, "resultados").every((n) => n.category === "resultados")).toBe(true);
    expect(publicMundialNews(MUNDIAL_SEED_NEWS, "clasificacion")).toHaveLength(1);
  });
  it("destacada y filtros válidos", () => {
    expect(pickFeatured(publicMundialNews(MUNDIAL_SEED_NEWS))?.id).toBe("seed-colombia-2026");
    expect(isMundialFilter("reybaud")).toBe(true);
    expect(isMundialFilter("hack")).toBe(false);
  });
  it("fecha literal y urls seguras", () => {
    expect(formatNewsDate("2026-10-01")).toBe("01/10/2026");
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
  });
  it("valida borrador admin", () => {
    const base = { title: "Título", summary: "Resumen suficiente", category: "reybaud" as const, published_on: "2026-12-01" };
    expect(validateMundialDraft(base)).toBeNull();
    expect(validateMundialDraft({ ...base, image_url: "https://a.com/x.jpg" })).toMatch(/crédito/);
    expect(validateMundialDraft({ ...base, published_on: "" })).toMatch(/fecha/);
  });
});
