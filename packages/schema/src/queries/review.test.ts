import { describe, expect, it } from 'vitest';
import { LadderSchema, SceneFixRoundQuotePayloadSchema, SceneFixRoundQuoteResultSchema, TakeLadderPayloadSchema } from './review';

describe('take.ladder schemas', () => {
  it('accepts an empty ladder and rejects an unknown action', () => {
    expect(LadderSchema.parse({ findings: [], recommended: null, rungs: [] }).recommended).toBeNull();
    expect(() => LadderSchema.parse({ findings: [], recommended: null, rungs: [{ rung: 'prompt_edit', tried: false, action: { kind: 'spend' } }] })).toThrow();
  });
  it('needs a take id', () => {
    expect(() => TakeLadderPayloadSchema.parse({})).toThrow();
  });
});

describe('scene.fixRoundQuote schemas', () => {
  it('needs a scene id and accepts an empty batch with a zero quote', () => {
    expect(() => SceneFixRoundQuotePayloadSchema.parse({})).toThrow();
    const r = SceneFixRoundQuoteResultSchema.parse({ items: [], needsYou: [], quote: { amount: 0, unit: 'credits', confidence: 'exact', items: [] }, openRound: null });
    expect(r.openRound).toBeNull();
  });
  it('rejects an item without issues and an unknown rung', () => {
    const quote = { amount: 0, unit: 'credits', confidence: 'exact', items: [] };
    expect(() => SceneFixRoundQuoteResultSchema.parse({ items: [{ takeId: 't', shotId: 's', issueIds: [] }], needsYou: [], quote, openRound: null })).toThrow();
    expect(() => SceneFixRoundQuoteResultSchema.parse({ items: [], needsYou: [{ takeId: 't', shotId: 's', rung: 'nope' }], quote, openRound: null })).toThrow();
  });
});
