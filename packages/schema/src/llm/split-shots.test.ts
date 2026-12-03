import * as z from 'zod';
import { describe, expect, it } from 'vitest';
import { SplitShotsInputSchema, SplitShotsOutputSchema } from './split-shots';

const shot = { order: 1, durationSec: 4, prompt: 'A paper crane lands on the table.', chainPrev: false };
const input = { sceneId: 's', nodeId: 'n', slugline: null, summary: null, text: null, maxDurationSec: null };

describe('scene.splitShots contract', () => {
  it('accepts shots with an order, a duration and a prompt', () => {
    expect(SplitShotsOutputSchema.safeParse({ shots: [shot, { ...shot, order: 2 }] }).success).toBe(true);
  });

  it('is closed: unknown keys fail at the top level and on a shot', () => {
    expect(SplitShotsOutputSchema.safeParse({ shots: [shot], extra: 1 }).success).toBe(false);
    expect(SplitShotsOutputSchema.safeParse({ shots: [{ ...shot, summary: 'x' }] }).success).toBe(false);
    expect(SplitShotsInputSchema.safeParse({ ...input, extra: 1 }).success).toBe(false);
  });

  it('needs at least one shot, a positive whole order, a positive duration and a prompt', () => {
    expect(SplitShotsOutputSchema.safeParse({ shots: [] }).success).toBe(false);
    expect(SplitShotsOutputSchema.safeParse({ shots: [{ ...shot, order: 0 }] }).success).toBe(false);
    expect(SplitShotsOutputSchema.safeParse({ shots: [{ ...shot, durationSec: 0 }] }).success).toBe(false);
    expect(SplitShotsOutputSchema.safeParse({ shots: [{ ...shot, prompt: '' }] }).success).toBe(false);
  });

  it('the JSON Schema is closed everywhere (additionalProperties: false)', () => {
    const js = z.toJSONSchema(SplitShotsOutputSchema) as unknown as { additionalProperties: boolean; properties: { shots: { items: { additionalProperties: boolean } } } };
    expect(js.additionalProperties).toBe(false);
    expect(js.properties.shots.items.additionalProperties).toBe(false);
  });
});
