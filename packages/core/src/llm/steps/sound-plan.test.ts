// sound.plan step (V12-T09): film scope; the context holds this scene's cuts and the previous music state and no other scene's text.
import { describe, expect, it } from 'vitest';
import { SoundPlanOutputSchema, type SoundPlan, type SoundPlanInput } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './sound-plan';

const plan: SoundPlan = { ambience: 'Rain', foley: [], music: { state: 'hold', note: '' }, entries: [{ shotId: 'a', cutOrd: 1, sound: 'Door' }, { shotId: 'a', cutOrd: 2, sound: 'Steps' }, { shotId: 'b', cutOrd: 1, sound: 'Cup' }], silences: [], transitions: [], isTurn: false };
const input: SoundPlanInput = {
  nodeId: 'n', sceneId: 's2', slugline: 'INT. KITCHEN - NIGHT', summary: 'Ana waits.', bible: 'Place: Kitchen',
  shots: [
    { shotId: 'a', cuts: [{ ord: 1, startSec: 0, endSec: 2, action: 'ACTION-ONE', dialogue: 'Hi.' }, { ord: 2, startSec: 2, endSec: 4, action: 'ACTION-TWO', dialogue: null }] },
    { shotId: 'b', cuts: [{ ord: 1, startSec: 0, endSec: 3, action: 'ACTION-THREE', dialogue: null }] },
  ],
  soundRules: ['Keep music under dialogue'], previousMusicState: 'swell',
};
const user = (i: SoundPlanInput) => (step.buildContext(i, { projectRoot: '/x' }) as { user: string }).user;

describe('sound.plan step', () => {
  it('is discovered with film scope, effort medium, 3 turns', () => {
    expect(discoverSteps().get('sound.plan')).toBe(step);
    expect([step.scope, step.effort, step.maxTurns]).toEqual(['film', 'medium', 3]);
  });
  it('context holds this scene, its cuts, the rules and the previous music state, and no other scene text', () => {
    const u = user(input); // the input type has no place for another scene's text
    for (const s of ['INT. KITCHEN - NIGHT', 'Ana waits.', 'Place: Kitchen', 'ACTION-ONE', 'ACTION-TWO', 'ACTION-THREE', 'Hi.', 'Keep music under dialogue', 'swell']) expect(u).toContain(s);
    expect(u).not.toContain('TEXT-OF-SCENE-ONE');
  });
  it('custom (no rules) sends no sound-rules block; no previous plan sends no music line', () => {
    const u = user({ ...input, soundRules: [], previousMusicState: null });
    expect(u).not.toContain('Keep music');
    expect(u).not.toMatch(/ound rules/);
    expect(u).not.toMatch(/Previous scene/);
  });
  it('the output schema refuses a missing field', () => {
    expect(SoundPlanOutputSchema.safeParse({ plan }).success).toBe(true);
    const rest: Record<string, unknown> = { ...plan };
    delete rest['isTurn'];
    expect(SoundPlanOutputSchema.safeParse({ plan: rest }).success).toBe(false);
  });
  it('postValidate refuses an unknown shot or cut and a cut with no entry', () => {
    expect(step.postValidate!({ plan }, input)).toEqual([]);
    expect(step.postValidate!({ plan: { ...plan, entries: [...plan.entries, { shotId: 'zz', cutOrd: 1, sound: 'X' }] } }, input).length).toBeGreaterThan(0);
    expect(step.postValidate!({ plan: { ...plan, entries: [...plan.entries, { shotId: 'a', cutOrd: 9, sound: 'X' }] } }, input).length).toBeGreaterThan(0);
    expect(step.postValidate!({ plan: { ...plan, entries: plan.entries.slice(1) } }, input).length).toBeGreaterThan(0);
    expect(step.postValidate!({ plan: { ...plan, silences: [{ shotId: 'zz', cutOrd: 1, durationSec: 1, reason: '' }] } }, input).length).toBeGreaterThan(0);
  });
});
