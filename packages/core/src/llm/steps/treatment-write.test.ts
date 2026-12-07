// treatment.write step (V5-T11, SQ-05): discovered, film scope, context content, schema, postValidate. No real backend.
import { describe, expect, it } from 'vitest';
import { TreatmentWriteOutputSchema, type Treatment, type TreatmentWriteInput } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './treatment-write';

const st = { name: 'n', outline: 'o', reason: 'r' };
const treatment: Treatment = {
  structures: [st, st, st], chosenIndex: 0, chosenReason: 'c', logline: 'l', subject: 's', goal: 'g', openingQuestion: 'q',
  arc: { setup: 'a', turn: 'b', ending: 'c' }, endingAnswer: 'e', benchmark: null,
  shotList: [{ shot: 'wide', reason: 'place', beatIndex: 0 }],
  beats: [{ kind: 'hook', atSec: 0, text: 'x' }, { kind: 'ending', atSec: 50, text: 'y' }],
};
const input: TreatmentWriteInput = {
  nodeId: 'n', idea: { premise: 'IDEA-PREMISE', logline: 'IDEA-LOG', synopsis: null, acts: [{ name: 'Act one', summary: 'S' }] },
  script: { text: 'SCRIPT-TEXT', cut: true }, brief: null, videoType: 'Short film', structureOptions: ['three acts: setup, confrontation, resolution'],
  defaultLengthSec: 300, preferences: { lengthSec: 60, aspectRatio: '16:9', mustHaveShots: ['a rooftop'] },
  benchmark: { learn: 'LEARN-X', avoid: 'AVOID-Y' }, styleLock: 'Style lock: lens 35mm.', filmLengthSec: 60,
};
const user = (i: TreatmentWriteInput) => (step.buildContext(i, { projectRoot: '/x' }) as { user: string }).user;

describe('treatment.write step', () => {
  it('is discovered with film scope, effort high, 3 turns', () => {
    expect(discoverSteps().get('treatment.write')).toBe(step);
    expect([step.scope, step.effort, step.maxTurns]).toEqual(['film', 'high', 3]);
  });
  it('context holds the idea, the script, structure options, preferences, benchmark and style lock', () => {
    const u = user(input);
    for (const s of ['IDEA-PREMISE', 'IDEA-LOG', 'Act one', 'SCRIPT-TEXT', 'cut to the first 120,000', 'Short film', 'three acts', '300 s', '60 s', '16:9', 'a rooftop', 'LEARN-X', 'AVOID-Y', 'lens 35mm']) expect(u).toContain(s);
  });
  it('custom sends no structure options; a missing idea or script is left out', () => {
    const u = user({ ...input, idea: null, script: null, structureOptions: [] });
    expect(u).not.toContain('Structure options');
    expect(u).not.toContain('Idea premise');
    expect(u).not.toContain('Script');
  });
  it('the output schema refuses a missing field', () => {
    expect(TreatmentWriteOutputSchema.safeParse({ treatment }).success).toBe(true);
    const rest: Record<string, unknown> = { ...treatment };
    delete rest['subject'];
    expect(TreatmentWriteOutputSchema.safeParse({ treatment: rest }).success).toBe(false);
  });
  it('postValidate refuses a beat past the length and a beatIndex out of range', () => {
    expect(step.postValidate!({ treatment }, input)).toEqual([]);
    expect(step.postValidate!({ treatment }, { ...input, filmLengthSec: 40 })).toHaveLength(1);
    expect(step.postValidate!({ treatment }, { ...input, filmLengthSec: null })).toEqual([]);
    expect(step.postValidate!({ treatment: { ...treatment, shotList: [{ shot: 'w', reason: 'r', beatIndex: 2 }] } }, input)).toHaveLength(1);
  });
});
