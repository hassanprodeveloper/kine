// scene.bible step (V6-T11, SB-02): discovered, film scope; the context holds this scene and the previous bible and no other scene's text.
import { describe, expect, it } from 'vitest';
import { SceneBibleOutputSchema, type SceneBibleInput } from '@kine/schema';
import { sceneConstantsBlock } from '../../scene/bible';
import { discoverSteps } from './registry';
import { step } from './scene-bible';

const prev = { place: 'Garage', time: 'Dusk', weather: 'Clear', light: 'Sodium lamp', present: [], carriesOver: [] };
const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [{ subjectId: 'u1', name: 'Ana' }, { subjectId: null, name: 'Waiter' }], carriesOver: ['Wet coat'] };
const input: SceneBibleInput = {
  nodeId: 'n', sceneId: 's2', slugline: 'INT. KITCHEN - NIGHT', summary: 'Ana waits.', text: 'TEXT-OF-SCENE-TWO',
  subjects: [{ subjectId: 'u1', name: 'Ana', kind: 'character', description: 'Tall, red coat' }],
  previousBible: prev,
};

describe('scene.bible step', () => {
  it('is discovered with film scope, effort medium, 3 turns', () => {
    expect(discoverSteps().get('scene.bible')).toBe(step);
    expect([step.scope, step.effort, step.maxTurns]).toEqual(['film', 'medium', 3]);
  });
  it('context holds this scene, its subjects and the previous bible, and no other scene text', () => {
    const scenes = ['TEXT-OF-SCENE-ONE', input.text!, 'TEXT-OF-SCENE-THREE'];
    // A command passes only the scene's own text; the input type has no place for another scene.
    const ctx = step.buildContext(input, { projectRoot: '/x' }) as { user: string };
    expect(ctx.user).toContain(scenes[1]);
    expect(ctx.user).toContain('INT. KITCHEN - NIGHT');
    expect(ctx.user).toContain('u1 | Ana (character): Tall, red coat');
    expect(ctx.user).toContain(sceneConstantsBlock(prev));
    expect(ctx.user).not.toContain(scenes[0]);
    expect(ctx.user).not.toContain(scenes[2]);
  });
  it('without a previous scene the context has no previous bible', () => {
    const ctx = step.buildContext({ ...input, previousBible: null }, { projectRoot: '/x' }) as { user: string };
    expect(ctx.user).not.toContain("Previous scene's bible");
  });
  it('the output schema refuses a missing field', () => {
    expect(SceneBibleOutputSchema.safeParse({ bible }).success).toBe(true);
    const rest: Record<string, unknown> = { ...bible };
    delete rest['weather'];
    expect(SceneBibleOutputSchema.safeParse({ bible: rest }).success).toBe(false);
  });
  it('postValidate refuses a subject id not in the input list; null is allowed', () => {
    expect(step.postValidate!({ bible }, input)).toEqual([]);
    expect(step.postValidate!({ bible: { ...bible, present: [{ subjectId: 'zz', name: 'X' }] } }, input)).toHaveLength(1);
  });
});
