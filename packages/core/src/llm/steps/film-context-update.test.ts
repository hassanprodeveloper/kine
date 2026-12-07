// filmContext.update step (V17-T11): schemas, context text and postValidate; fake data only.
import { describe, expect, it } from 'vitest';
import { FilmContextUpdateOutputSchema, step } from './film-context-update';

const input = { current: '# Film context', brief: '{}', scenes: [{ number: 1, slugline: 'INT. HALL - DAY', summary: 'A letter.' }], looks: [{ subject: 'Ana', look: 'Day' }] };

describe('filmContext.update step', () => {
  it('is film-scoped, low effort, 3 turns, and its context carries the inputs', () => {
    expect(step).toMatchObject({ id: 'filmContext.update', scope: 'film', effort: 'low', maxTurns: 3 });
    const user = (step.buildContext(input, { projectRoot: '/x' }) as { user: string }).user;
    expect(user).toContain('S001 INT. HALL - DAY: A letter.');
    expect(user).toContain('Ana: Day');
  });
  it('accepts {markdown, changeSummary} and refuses empty markdown', () => {
    expect(FilmContextUpdateOutputSchema.safeParse({ markdown: '# x', changeSummary: 'y' }).success).toBe(true);
    expect(step.postValidate?.({ markdown: '  ', changeSummary: 'y' }, input)).toHaveLength(1);
    expect(step.postValidate?.({ markdown: '# x', changeSummary: 'y' }, input)).toEqual([]);
  });
});
