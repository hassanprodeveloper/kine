import { describe, expect, it } from 'vitest';
import { planMarkdown, resultsMarkdown, type ResultRow } from './table';

const row = (over: Partial<ResultRow> = {}): ResultRow => ({
  cellId: 'a__baseline',
  caseId: 'a',
  settingId: 'baseline',
  hypothesis: null,
  takesReviewed: 2,
  meanScores: { identity: 4, action: 3.5, camera: 4, look: 5, technical: 3 },
  passRate: 0.5,
  qcErrors: 1,
  status: 'ok',
  ...over,
});

describe('resultsMarkdown', () => {
  it('is byte-stable and prints missing numbers as a dash', () => {
    const rows = [row(), row({ cellId: 'b__baseline', takesReviewed: 0, qcErrors: 0, meanScores: { identity: null, action: null, camera: null, look: null, technical: null }, passRate: null, status: 'not run' })];
    expect(resultsMarkdown(rows)).toBe(resultsMarkdown(structuredClone(rows)));
    const lines = resultsMarkdown(rows).split('\n');
    expect(lines).toContain('| a__baseline | - | 2 | 4.00 | 3.50 | 4.00 | 5.00 | 3.00 | 0.50 | 1 | ok |');
    expect(lines).toContain('| b__baseline | - | 0 | - | - | - | - | - | - | 0 | not run |');
  });
});

describe('planMarkdown', () => {
  it('lists every cell and the quote, or says not quoted', () => {
    const cells = [{ cellId: 'a__baseline', root: '/x/a__baseline', promptPreview: 'hello' }];
    expect(planMarkdown(cells, null)).toContain('Cost: not quoted');
    const md = planMarkdown(cells, { amount: 3, unit: 'test', cap: { amount: 10, unit: 'test' } });
    expect(md).toContain('Cost: 3 test (cap 10 test)');
    expect(md).toContain('## a__baseline');
    expect(md).toBe(planMarkdown(cells, { amount: 3, unit: 'test', cap: { amount: 10, unit: 'test' } }));
  });
});
