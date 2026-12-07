import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OpenProject } from '../../project/service';
import { writeTreatment } from '../../treatment/store';
import { treatmentSummary } from '../../treatment/summary';
// scene.plan step (V6-T02, SB-04): discovered, film scope; the context holds this scene and its bible, the profile's shot rules and the move list.
import { describe, expect, it } from 'vitest';
import { CAMERA_MOVES, ScenePlanOutputSchema, type ScenePlanInput } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './scene-plan';

const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [], carriesOver: [] };
const input: ScenePlanInput = { nodeId: 'n', sceneId: 's2', slugline: 'INT. KITCHEN - NIGHT', summary: 'Ana waits.', text: 'TEXT-OF-SCENE-TWO', bible, shotRules: [] };
const ctx = (i: ScenePlanInput) => (step.buildContext(i, { projectRoot: '/x' }) as { user: string }).user;

const st = { name: 'Three acts', outline: 'o', reason: 'r' };
const treatment = { structures: [st, st, st], chosenIndex: 0, chosenReason: 'c', logline: 'A door is found.', subject: 's', goal: 'g', openingQuestion: 'q', arc: { setup: 'S', turn: 'T', ending: 'E' }, endingAnswer: 'e', benchmark: null, shotList: [], beats: [{ kind: 'hook' as const, atSec: 0, text: 'open' }] };
const withTreatment = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'kine-t15-'));
  writeTreatment({ root } as OpenProject, treatment, 'user', 1);
  return root;
};

describe('scene.plan step', () => {
  it('is discovered with film scope, effort high, 3 turns', () => {
    expect(discoverSteps().get('scene.plan')).toBe(step);
    expect([step.scope, step.effort, step.maxTurns]).toEqual(['film', 'high', 3]);
  });
  it('context holds this scene, its bible and every camera move', () => {
    const user = ctx(input);
    expect(user).toContain('TEXT-OF-SCENE-TWO');
    expect(user).toContain('INT. KITCHEN - NIGHT');
    expect(user).toContain('Place: Kitchen');
    for (const m of CAMERA_MOVES) expect(user).toContain(m);
  });
  it('omits the shot rules line when the list is empty and lists them otherwise', () => {
    expect(ctx(input)).not.toContain('Shot rules');
    expect(ctx({ ...input, shotRules: ['Cover dialogue with two angles'] })).toContain('- Cover dialogue with two angles');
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
  it('the output schema refuses a plan without coverage', () => {
    const plan = { intent: 'x', coverage: [{ purpose: 'p', framing: 'wide', camera: { kind: 'static' }, reason: 'r' }], signatureShot: null, moveVariety: '' };
    expect(ScenePlanOutputSchema.safeParse({ plan }).success).toBe(true);
    expect(ScenePlanOutputSchema.safeParse({ plan: { ...plan, coverage: [] } }).success).toBe(false);
  });
});
