import { describe, expect, it } from 'vitest';
import { DirectorReviewOutputSchema } from './director-review';

const fix = { area: 'story', target: { kind: 'film', id: null }, problem: 'p', fix: 'f', severity: 'major' };
describe('DirectorReviewOutputSchema', () => {
  it('accepts 30 fixes and refuses 31', () => {
    expect(DirectorReviewOutputSchema.safeParse({ summary: 's', fixes: Array(30).fill(fix) }).success).toBe(true);
    expect(DirectorReviewOutputSchema.safeParse({ summary: 's', fixes: Array(31).fill(fix) }).success).toBe(false);
  });
  it('refuses an unknown area', () => {
    expect(DirectorReviewOutputSchema.safeParse({ summary: 's', fixes: [{ ...fix, area: 'color' }] }).success).toBe(false);
  });
});
