// script.review step (V5-T05): film scope, context with and without a treatment, postValidate.
import { describe, expect, it } from 'vitest';
import type { ScriptReviewInput, ScriptReviewOutput } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './script-review';

const base: ScriptReviewInput = { nodeId: 'n', script: 'INT. ROOF - DAY\nAna climbs.', scriptCut: false, sceneCount: 2, treatment: null, brief: null, videoType: 'Short film', structureOptions: ['one situation in real time'] };
const withTreatment: ScriptReviewInput = {
  ...base,
  treatment: { logline: 'A climber faces fear.', structure: 'Circular', arc: { setup: 'Ana arrives', turn: 'She slips', ending: 'She descends' }, beats: [{ kind: 'hook', atSec: 0, text: 'Wind howls' }] },
};
const out = (sceneNumber: number | null): ScriptReviewOutput => ({ summary: 's', problems: [{ area: 'clarity', sceneNumber, problem: 'p', suggestion: 'f', severity: 'minor' }] });
const user = (i: ScriptReviewInput) => (step.buildContext(i, { projectRoot: '/x' }) as { user: string }).user;

describe('script.review step', () => {
  it('is discovered with film scope, effort high, 3 turns', () => {
    expect(discoverSteps().get('script.review')).toBe(step);
    expect([step.scope, step.effort, step.maxTurns]).toEqual(['film', 'high', 3]);
  });
  it('context holds the script, type and options; the treatment only when present', () => {
    const a = user(base);
    for (const s of ['Ana climbs.', 'Short film', 'one situation in real time']) expect(a).toContain(s);
    expect(a).not.toContain('Treatment:');
    const b = user(withTreatment);
    for (const s of ['Treatment:', 'A climber faces fear.', 'Circular', 'She slips', 'Wind howls']) expect(b).toContain(s);
  });
  it('notes a cut script', () => {
    expect(user({ ...base, scriptCut: true })).toContain('only its first part');
    expect(user(base)).not.toContain('only its first part');
  });
  it('postValidate refuses a scene number above the scene count when scenes exist', () => {
    expect(step.postValidate!(out(null), base)).toEqual([]);
    expect(step.postValidate!(out(2), base)).toEqual([]);
    expect(step.postValidate!(out(3), base)).toHaveLength(1);
    expect(step.postValidate!(out(9), { ...base, sceneCount: 0 })).toEqual([]);
  });
});
