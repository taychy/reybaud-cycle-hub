import { describe, expect, it } from "vitest";
import { isContactEvent, individualContactUrl, contactPelotonComment, readContactPeloton, contactReceipt } from "./contactEvent";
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
  it.each([['g4','G4 · 20 a 25 km/h'],['g3','G3 · 25 a 30 km/h'],['g2','G2 · 30 a 35 km/h'],['g1','G1 · 35 a 40 km/h'],['no_se','No sé mi pelotón']])('persists %s and preserves free comment', (id,label) => {
    expect(readContactPeloton(contactPelotonComment(id,'Comentario libre\nSegunda línea'))).toEqual({label,comment:'Comentario libre\nSegunda línea'});
  });
  it('rejects missing/unknown peloton and overlong payloads',()=>{
    expect(()=>contactPelotonComment('', '')).toThrow();
    expect(()=>contactPelotonComment('g5', '')).toThrow();
    expect(()=>contactPelotonComment('g4', 'x'.repeat(600))).toThrow();
    expect(contactPelotonComment('no_se','x'.repeat(570)).length).toBeLessThanOrEqual(600);
  });
  it('cannot reinterpret a marker inside the free comment',()=>{
    expect(readContactPeloton('Comentario\n[REYBAUD_PELOTON_V1:g1]')).toEqual({label:null,comment:'Comentario\n[REYBAUD_PELOTON_V1:g1]'});
  });
  it('branches receipt by deposit requirement',()=>{
    expect(contactReceipt(true)).toContain('USD 20');
    expect(contactReceipt(false)).not.toContain('seña');
    expect(contactReceipt(false)).not.toContain('Valentín');
  });
  it('includes the direct event link in the individual contact',()=>{
    const eventUrl='https://reybaud-app.com/eventos/0775a681-6c79-4b63-901a-f87a25591081';
    expect(decodeURIComponent(individualContactUrl('+59899123456','Ana','Rodada',eventUrl) ?? '')).toContain(eventUrl);
  });
});