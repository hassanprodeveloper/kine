// FB2-T03 (spec 18 §4.3): every step declares whether it joins the film session; a new step must be listed here.
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { defineStep } from './define';
import { discoverSteps } from './registry';

const FRESH = ['take.review', 'take.analyzeIssue', 'take.endState', 'sheet.inspect', 'preflight.check', 'director.review', 'skills.triage', 'studio.refinePrompt'];
const FILM = [
  'content.rewrite', 'filmContext.update', 'film.writeGuide', 'idea.expand', 'lesson.propose', 'look.derive', 'scene.bible', 'scene.edit',
  'scene.plan', 'scene.splitShots', 'script.extract', 'script.review', 'script.write', 'sheet.writePrompt', 'shot.fixIssues',
  'shot.writePrompts', 'sound.plan', 'take.revise', 'treatment.write',
];
const EXPECTED: Record<string, 'film' | 'fresh'> = { ...Object.fromEntries(FRESH.map((i) => [i, 'fresh'])), ...Object.fromEntries(FILM.map((i) => [i, 'film'])) };

describe('step session field (FB2-T03)', () => {
  it('every registered step has an inline entry and the registry agrees', () => {
    const actual = Object.fromEntries(discoverSteps().list().map((s) => [s.id, s.session]));
    expect(actual).toEqual(EXPECTED);
  });

  it('defineStep defaults by scope and rejects film on studio/app', () => {
    const base = { id: 'x.y', input: z.any(), output: z.any(), instructions: '', buildContext: () => ({ user: '' }), effort: 'low', maxTurns: 1 };
    expect(defineStep({ ...base, scope: 'film' }).session).toBe('film');
    expect(defineStep({ ...base, scope: 'film', session: 'fresh' }).session).toBe('fresh');
    expect(defineStep({ ...base, scope: 'studio' }).session).toBe('fresh');
    expect(() => defineStep({ ...base, scope: 'studio', session: 'film' })).toThrow();
    expect(() => defineStep({ ...base, scope: 'app', session: 'film' })).toThrow();
  });
});
