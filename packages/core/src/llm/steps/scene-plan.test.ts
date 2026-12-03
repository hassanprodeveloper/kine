// scene.plan step (V6-T02, SB-04): discovered, film scope; the context holds this scene and its bible, the profile's shot rules and the move list.
import { describe, expect, it } from 'vitest';
import { CAMERA_MOVES, ScenePlanOutputSchema, type ScenePlanInput } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './scene-plan';

const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [], carriesOver: [] };
const input: ScenePlanInput = { nodeId: 'n', sceneId: 's2', slugline: 'INT. KITCHEN - NIGHT', summary: 'Ana waits.', text: 'TEXT-OF-SCENE-TWO', bible, shotRules: [] };
const ctx = (i: ScenePlanInput) => (step.buildContext(i, { projectRoot: '/x' }) as { user: string }).user;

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
  it('the output schema refuses a plan without coverage', () => {
    const plan = { intent: 'x', coverage: [{ purpose: 'p', framing: 'wide', camera: { kind: 'static' }, reason: 'r' }], signatureShot: null, moveVariety: '' };
    expect(ScenePlanOutputSchema.safeParse({ plan }).success).toBe(true);
    expect(ScenePlanOutputSchema.safeParse({ plan: { ...plan, coverage: [] } }).success).toBe(false);
  });
});
