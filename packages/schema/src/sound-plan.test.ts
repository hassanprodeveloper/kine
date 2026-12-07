import { expect, it } from 'vitest';
import { SoundPlanSchema } from './sound-plan';

const ok = { ambience: 'Rain on tin roof', foley: ['Footsteps'], music: { state: 'hold', note: '' }, entries: [{ shotId: 'a', cutOrd: 1, sound: 'Door' }], silences: [{ shotId: 'a', cutOrd: 1, durationSec: 1, reason: '' }], transitions: [{ kind: 'j_cut', fromShotId: 'a', toShotId: 'b', leadSec: 1 }], isTurn: false };
const bad = (patch: object) => SoundPlanSchema.safeParse({ ...ok, ...patch }).success;

it('accepts a full plan and an empty one', () => {
  expect(SoundPlanSchema.safeParse(ok).success).toBe(true);
  expect(SoundPlanSchema.safeParse({ ...ok, foley: [], entries: [], silences: [], transitions: [] }).success).toBe(true);
});
it('refuses out-of-range values', () => {
  expect(bad({ entries: [{ shotId: 'a', cutOrd: 0, sound: 'x' }] })).toBe(false);
  expect(bad({ silences: [{ shotId: 'a', cutOrd: 1, durationSec: 0.1, reason: '' }] })).toBe(false);
  expect(bad({ silences: [{ shotId: 'a', cutOrd: 1, durationSec: 11, reason: '' }] })).toBe(false);
  expect(bad({ transitions: [{ kind: 'l_cut', fromShotId: 'a', toShotId: 'b', leadSec: 6 }] })).toBe(false);
  expect(bad({ music: { state: 'loud', note: '' } })).toBe(false);
  expect(bad({ foley: Array.from({ length: 9 }, () => 'x') })).toBe(false);
  expect(bad({ extra: 1 })).toBe(false);
});
