import { describe, it, expect } from 'vitest';
import { nativeParticipantEmails, nativePreflightSchema, nativeCheckoutSummarySchema } from './tripNativeHandoff';

describe('Preparación nativa administrativa', () => {
  it('identifica a cada persona del grupo sin sobrecontar', () => {
    expect(nativeParticipantEmails([' Ana@example.invalid ', 'LUIS@example.invalid'], 2)).toEqual(['ana@example.invalid', 'luis@example.invalid']);
    expect(() => nativeParticipantEmails(['ana@example.invalid'], 2)).toThrow();
  });
  it('rechaza dos participantes con el mismo contacto', () => {
    expect(() => nativeParticipantEmails(['ANA@example.invalid', 'ana@example.invalid'], 2)).toThrow(/distinto/);
  });
  it('no confunde preparación con habilitación de cobro', () => {
    const data = { ok: true, can_prepare: true, converted: false, reservation_count: 0, blockers: [], payment_enabled: false };
    expect(nativePreflightSchema.parse(data).payment_enabled).toBe(false);
    expect(() => nativePreflightSchema.parse({ ...data, payment_enabled: true })).toThrow();
  });
  it('el resumen contractual conserva precio por persona y cuotas 30/35/35', () => {
    const summary = { event_id: '408a8eb8-fb62-4a50-ad6d-040bd5716797', package_id: 'f6f4bc69-e7cb-42b6-9d6e-063104bf215a', package: 'Doble', check_in: '2027-01-18', check_out: '2027-01-24', price: 1950000, currency: 'ARS', payment_plan: { calculated: { total: 1950000, installments: [{ numero: 0, descripcion: 'Seña', monto: 585000, due_date: '2026-11-28' }, { numero: 1, descripcion: 'Cuota 1', monto: 682500, due_date: '2026-12-15' }, { numero: 2, descripcion: 'Cuota 2', monto: 682500, due_date: '2027-01-10' }] } } };
    const disclosed = { ...summary, provider: { name: 'Proveedor QA', tax_id: 'Identidad QA', address: 'Domicilio QA', contact: 'Canal QA' }, insurance: { accredited: true, policy_number: 'Póliza exclusivamente QA', proof_reference: 'Documento exclusivamente QA', insurer: 'Seguro QA', validity: 'Vigencia QA', risks: 'Riesgos QA', limits: 'Limites QA', exclusions: 'Exclusiones QA' }, source_sha256: 'a'.repeat(64) };
    expect(nativeCheckoutSummarySchema.parse(disclosed).price).toBe(1950000);
    expect(() => nativeCheckoutSummarySchema.parse({ ...disclosed, price: 1420000 })).toThrow();
    expect(() => nativeCheckoutSummarySchema.parse({ ...disclosed, currency: 'USD' })).toThrow();
    expect(() => nativeCheckoutSummarySchema.parse({ ...disclosed, provider: { ...disclosed.provider, address: '' } })).toThrow();
    expect(() => nativeCheckoutSummarySchema.parse({ ...disclosed, insurance: null })).toThrow();
  });
});