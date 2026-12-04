import { describe, expect, it } from 'vitest';
import { LadderSchema, TakeLadderPayloadSchema } from './review';

describe('take.ladder schemas', () => {
  it('accepts an empty ladder and rejects an unknown action', () => {
    expect(LadderSchema.parse({ findings: [], recommended: null, rungs: [] }).recommended).toBeNull();
    expect(() => LadderSchema.parse({ findings: [], recommended: null, rungs: [{ rung: 'prompt_edit', tried: false, action: { kind: 'spend' } }] })).toThrow();
  });
  it('needs a take id', () => {
    expect(() => TakeLadderPayloadSchema.parse({})).toThrow();
  });
});
