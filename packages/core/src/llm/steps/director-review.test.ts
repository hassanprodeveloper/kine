// director.review step (V12-T05): film scope, context content, postValidate.
import { describe, expect, it } from 'vitest';
import type { DirectorReviewInput, DirectorReviewOutput } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './director-review';

const input: DirectorReviewInput = {
  nodeId: 'n', brief: null, videoType: 'Short film', profile: { soundRules: ['Keep music under dialogue'], shotRules: [], pacing: { minSubtitleHoldSec: 1 }, checks: [] },
  scenes: [{ sceneId: 's1', slugline: 'INT. ROOF - DAY', summary: 'Ana climbs.', planIntent: null, sound: { ambience: 'Wind', musicState: 'hold', silenceCount: 2 }, failedReviewCount: 1 }],
  scenesNotShown: 3, findings: [{ area: 'sound', message: 'No turn scene' }], sceneIds: ['s1'], shotIds: ['h1'],
};
const out = (target: DirectorReviewOutput['fixes'][number]['target']): DirectorReviewOutput => ({ summary: 's', fixes: [{ area: 'story', target, problem: 'p', fix: 'f', severity: 'minor' }] });

describe('director.review step', () => {
  it('is discovered with film scope, effort high, 3 turns', () => {
    expect(discoverSteps().get('director.review')).toBe(step);
    expect([step.scope, step.effort, step.maxTurns]).toEqual(['film', 'high', 3]);
  });
  it('context shows the scene, "no plan", the sound summary, the failed count, the note and the findings', () => {
    const u = (step.buildContext(input, { projectRoot: '/x' }) as { user: string }).user;
    for (const s of ['INT. ROOF - DAY', 'no plan', 'ambience Wind; music hold; 2 silences', 'failed review: 1', '3 more scenes not shown', 'No turn scene', 'Keep music under dialogue']) expect(u).toContain(s);
  });
  it('postValidate refuses an unknown scene or shot id and a film target with an id', () => {
    expect(step.postValidate!(out({ kind: 'film', id: null }), input)).toEqual([]);
    expect(step.postValidate!(out({ kind: 'scene', id: 's1' }), input)).toEqual([]);
    expect(step.postValidate!(out({ kind: 'shot', id: 'h1' }), input)).toEqual([]);
    expect(step.postValidate!(out({ kind: 'shot', id: 'zz' }), input)).toHaveLength(1);
    expect(step.postValidate!(out({ kind: 'scene', id: 'zz' }), input)).toHaveLength(1);
    expect(step.postValidate!(out({ kind: 'scene', id: null }), input)).toHaveLength(1);
    expect(step.postValidate!(out({ kind: 'film', id: 's1' }), input)).toHaveLength(1);
  });
});
