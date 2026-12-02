// lesson.propose step (S21-T03, DL-100): discovered, film scope, no vision; context carries the grouped issues and the existing lesson.
import { describe, expect, it } from 'vitest';
import { LessonProposeOutputSchema } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './lesson-propose';
import merged from './__fixtures__/lesson-propose.json';
import fresh from './__fixtures__/lesson-propose-new.json';

const base = {
  nodeId: 'n',
  category: 'anatomy_artifact',
  scope: { kind: 'look', id: 'l1', modelId: null, cardKind: null },
  issues: [{ description: 'Six fingers', fixInstruction: 'Show five fingers', likelyCause: 'model_limit', cardKind: 'shot_video' }],
};

describe('lesson.propose step', () => {
  it('is discovered with film scope and no vision', () => {
    expect(discoverSteps().get('lesson.propose')).toBe(step);
    expect(step.scope).toBe('film');
    expect(step.requires?.vision).toBeUndefined();
  });
  it('puts the grouped issues and the existing lesson (with the dedupe instruction) in the context', () => {
    const none = step.buildContext({ ...base, existing: null }, { projectRoot: '/x' }) as { user: string };
    expect(none.user).toContain('Six fingers → Show five fingers');
    expect(none.user).toContain('Existing lesson: none.');
    const some = step.buildContext({ ...base, existing: { id: 'L1', text: 'Keep hands simple.' } }, { projectRoot: '/x' }) as { user: string };
    expect(some.user).toContain('Existing lesson (id L1): Keep hands simple.');
    expect(some.user).toContain('Return the same id if it already covers this, else a merged sentence.');
  });
  it('the recorded outputs match the closed schema (≤ 25 words)', () => {
    expect(LessonProposeOutputSchema.safeParse(merged).success).toBe(true);
    expect(LessonProposeOutputSchema.safeParse(fresh).success).toBe(true);
    expect(LessonProposeOutputSchema.safeParse({ lesson: Array(26).fill('w').join(' ') }).success).toBe(false);
  });
});
