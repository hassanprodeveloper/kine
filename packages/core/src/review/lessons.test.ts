// afterReviewIssues (V9-T07): no issues → no proposal and no error; covered end to end in commands/take/review.test.ts.
import { describe, expect, it } from 'vitest';
import { afterReviewIssues } from './lessons';

describe('afterReviewIssues', () => {
  it('writes nothing and proposes nothing for a review without issues', async () => {
    const calls: string[] = [];
    const open = { tx: (f: (t: { sqlite: unknown }) => void) => f({ sqlite: { prepare: () => ({ get: () => undefined }) } }), events: { emit: () => calls.push('emit') } };
    const ctx = { now: 1, client: { id: 'c' } };
    await expect(afterReviewIssues(ctx as never, open as never, 't', [], [])).resolves.toEqual([]);
    expect(calls).toEqual([]);
  });
});
