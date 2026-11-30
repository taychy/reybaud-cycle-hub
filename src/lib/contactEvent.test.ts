import { describe, expect, it } from "vitest";
import { isContactEvent, individualContactUrl } from "./contactEvent";
describe("contact-only opt-in", () => {
  it("only activates explicitly per event, never for ordinary trips", () => {
    expect(isContactEvent({ booking_mode: "contact_only" })).toBe(true);
    expect(isContactEvent({ assisted_sale: { enabled: true } })).toBe(false);
    expect(isContactEvent(null)).toBe(false);
  });
  it("admin initiates an individual WhatsApp contact, not a participant payment demand", () => {
    const url = individualContactUrl("+598 99 123 456", "Ana", "Rodada");
    expect(url?.startsWith("https://wa.me/59899123456?")).toBe(true);
    expect(individualContactUrl("12", "Ana", "Rodada")).toBeNull();
  });
});