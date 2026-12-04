import { expect, it } from 'vitest';
import { CreditEntryInputSchema, CreditsLedgerSchema, CREDIT_KINDS } from './credits';

it('input defaults leave licence null and cleared false; rejects bad kind and long fields', () => {
  const e = CreditEntryInputSchema.parse({ kind: 'font', name: 'F', ownership: 'third_party' });
  expect(e).toMatchObject({ licence: null, cleared: false, assetId: null });
  expect(CREDIT_KINDS).toContain('voice');
  expect(() => CreditEntryInputSchema.parse({ kind: 'x', name: 'F', ownership: 'generated' })).toThrow();
  expect(() => CreditEntryInputSchema.parse({ kind: 'font', name: 'F', ownership: 'generated', note: 'n'.repeat(501) })).toThrow();
  expect(CreditsLedgerSchema.parse({ entries: [], flags: [] })).toEqual({ entries: [], flags: [] });
});
