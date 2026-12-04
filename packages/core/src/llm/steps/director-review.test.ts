import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OpenProject } from '../../project/service';
import { writeTreatment } from '../../treatment/store';
import { treatmentSummary } from '../../treatment/summary';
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

const st = { name: 'Three acts', outline: 'o', reason: 'r' };
const treatment = { structures: [st, st, st], chosenIndex: 0, chosenReason: 'c', logline: 'A door is found.', subject: 's', goal: 'g', openingQuestion: 'q', arc: { setup: 'S', turn: 'T', ending: 'E' }, endingAnswer: 'e', benchmark: null, shotList: [], beats: [{ kind: 'hook' as const, atSec: 0, text: 'open' }] };
const withTreatment = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'kine-t15-'));
  writeTreatment({ root } as OpenProject, treatment, 'user', 1);
  return root;
};

describe('director.review step', () => {
  it('is discovered with film scope, effort high, 3 turns', () => {
    expect(discoverSteps().get('director.review')).toBe(step);
    expect([step.scope, step.effort, step.maxTurns]).toEqual(['film', 'high', 3]);
  });
  it('context shows the scene, "no plan", the sound summary, the failed count, the note and the findings', () => {
    const u = (step.buildContext(input, { projectRoot: '/x' }) as { user: string }).user;
    for (const s of ['INT. ROOF - DAY', 'no plan', 'ambience Wind; music hold; 2 silences', 'failed review: 1', '3 more scenes not shown', 'No turn scene', 'Keep music under dialogue']) expect(u).toContain(s);
  });
  it('adds the treatment summary once when a treatment exists and is unchanged without one (V5-T15)', () => {
    const root = withTreatment();
    const summary = treatmentSummary(treatment);
    const user = (step.buildContext(input, { projectRoot: root }) as { user: string }).user;
    expect(user.split(summary)).toHaveLength(2);
    expect(user).toContain('Treatment:\n');
    const without = (step.buildContext(input, { projectRoot: '/x' }) as { user: string }).user;
    expect(without).not.toContain('Treatment');
    expect(user.replace(`Treatment:\n${summary}\n\n`, '')).toBe(without);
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
