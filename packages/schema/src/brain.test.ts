import { expect, it } from 'vitest';
import { BrainEffortSchema, BrainSettingsSchema } from './brain';

it('accepts effort slugs', () => {
  for (const v of ['medium', 'xhigh', 'ultra-2']) expect(BrainEffortSchema.safeParse(v).success).toBe(true);
});
it('rejects bad effort values', () => {
  for (const v of ['Medium', '1low', '', 'a'.repeat(33)]) expect(BrainEffortSchema.safeParse(v).success).toBe(false);
});
it('rejects an extra key', () => {
  expect(BrainSettingsSchema.safeParse({ backend: 'b', model: 'm', effort: 'low', x: 1 }).success).toBe(false);
  expect(BrainSettingsSchema.safeParse({ backend: 'b', model: 'm', effort: 'low' }).success).toBe(true);
});
