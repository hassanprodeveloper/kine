import { describe, expect, it } from 'vitest';
import { EMPTY_REVIEW_RECORD, ReviewRecordSchema, RubricScoresSchema, TakeReviewOutputSchema, rubricPasses } from './review';

const s = (n: number) => ({ identity: n, action: n, camera: n, look: n, technical: n });
describe('rubric', () => {
  it('refuses 0, 6 and 2.5', () => {
    for (const v of [0, 6, 2.5]) expect(RubricScoresSchema.safeParse({ ...s(3), look: v }).success).toBe(false);
    expect(RubricScoresSchema.safeParse(s(3)).success).toBe(true);
  });
  it('rubricPasses', () => {
    expect(rubricPasses(s(3))).toBe(true);
    expect(rubricPasses({ ...s(3), camera: 2 })).toBe(false);
  });
  it('output needs an issue for an axis below 3', () => {
    const base = { scores: { ...s(4), action: 2 }, issues: [], summary: 'x' };
    expect(TakeReviewOutputSchema.safeParse(base).success).toBe(false);
    const issue = { axis: 'action', category: 'composition', severity: 'low', description: 'd', fixInstruction: 'f', likelyCause: 'prompt' };
    expect(TakeReviewOutputSchema.safeParse({ ...base, issues: [issue] }).success).toBe(true);
  });
  it('empty record is valid', () => {
    expect(ReviewRecordSchema.parse(EMPTY_REVIEW_RECORD)).toEqual({ review: null, qc: null, fixRound: null });
  });
});
