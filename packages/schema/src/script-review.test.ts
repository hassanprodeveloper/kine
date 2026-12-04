// script.review schemas (V5-T05, Q-V5-7): output bounds.
import { describe, expect, it } from 'vitest';
import { ScriptReviewOutputSchema, SCRIPT_REVIEW_MAX_PROBLEMS } from './script-review';

const problem = { area: 'pacing', sceneNumber: null, problem: 'Slow middle', suggestion: 'Cut the dinner', severity: 'minor' } as const;

describe('ScriptReviewOutputSchema', () => {
  it('accepts 30 problems and refuses 31', () => {
    const mk = (n: number) => ({ summary: 'ok', problems: Array.from({ length: n }, () => problem) });
    expect(SCRIPT_REVIEW_MAX_PROBLEMS).toBe(30);
    expect(ScriptReviewOutputSchema.safeParse(mk(30)).success).toBe(true);
    expect(ScriptReviewOutputSchema.safeParse(mk(31)).success).toBe(false);
  });
  it('refuses an unknown area, a scene number of 0 and a long summary', () => {
    expect(ScriptReviewOutputSchema.safeParse({ summary: 's', problems: [{ ...problem, area: 'sound' }] }).success).toBe(false);
    expect(ScriptReviewOutputSchema.safeParse({ summary: 's', problems: [{ ...problem, sceneNumber: 0 }] }).success).toBe(false);
    expect(ScriptReviewOutputSchema.safeParse({ summary: 'x'.repeat(601), problems: [] }).success).toBe(false);
  });
});
