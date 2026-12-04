import { describe, expect, it } from 'vitest';
import { checkBudget, quoteRun, type BudgetCell, type BudgetConfig } from './budget';

const src = 'https://example.invalid/price';
const cell = (nSubjects: number, inAssetImages: boolean): BudgetCell => ({
  evalCase: { subjects: Array.from({ length: nSubjects }, (_, i) => ({ key: `s${i}` })) },
  setting: { stylePolicy: { inAssetImages } },
});
const cfg = (over: Partial<BudgetConfig> = {}): BudgetConfig => ({
  videoModelId: 'vid',
  imageModelId: 'img',
  takesPerCell: 2,
  cap: { amount: 100, unit: 'u' },
  prices: { vid: { amount: 3, unit: 'u', source: src }, img: { amount: 0.5, unit: 'u', source: src } },
  ...over,
});
const cells = [cell(2, true), cell(3, false)];

describe('quoteRun', () => {
  it('counts video takes per cell and look-sheet takes only where style is in asset images', () => {
    const q = quoteRun(cfg(), cells);
    expect(q.lines.map((l) => [l.modelId, l.takes])).toEqual([['vid', 4], ['img', 2]]);
    expect(q.amount).toBe(13);
    expect(q.unit).toBe('u');
  });
  it('rounds to 2 decimals', () => {
    expect(quoteRun(cfg({ prices: { vid: { amount: 0.333, unit: 'u', source: src }, img: { amount: 0.001, unit: 'u', source: src } } }), cells).amount).toBe(1.33);
  });
});

describe('checkBudget', () => {
  it('refuses a missing price, naming the model', () => {
    const r = checkBudget(cfg({ prices: { vid: { amount: 3, unit: 'u', source: src } } }), cells, 13);
    expect(r).toMatchObject({ ok: false, reason: 'price_missing', quote: null });
    expect(!r.ok && r.message).toContain('img');
  });
  it('refuses a price without an https source', () => {
    const r = checkBudget(cfg({ prices: { vid: { amount: 3, unit: 'u', source: 'http://x.test' }, img: { amount: 1, unit: 'u', source: src } } }), cells, 13);
    expect(r).toMatchObject({ ok: false, reason: 'price_missing' });
  });
  it('refuses two units and a cap in another unit', () => {
    expect(checkBudget(cfg({ prices: { vid: { amount: 3, unit: 'u', source: src }, img: { amount: 1, unit: 'v', source: src } } }), cells, 13)).toMatchObject({ ok: false, reason: 'unit_mismatch' });
    expect(checkBudget(cfg({ cap: { amount: 100, unit: 'z' } }), cells, 13)).toMatchObject({ ok: false, reason: 'unit_mismatch' });
  });
  it('refuses over the cap with both numbers', () => {
    const r = checkBudget(cfg({ cap: { amount: 10, unit: 'u' } }), cells, 13);
    expect(r).toMatchObject({ ok: false, reason: 'over_cap' });
    expect(!r.ok && r.message).toContain('13');
    expect(!r.ok && r.message).toContain('10');
  });
  it('refuses an unconfirmed quote and names the confirm value', () => {
    for (const c of [null, 12]) {
      const r = checkBudget(cfg(), cells, c);
      expect(r).toMatchObject({ ok: false, reason: 'not_confirmed' });
      expect(!r.ok && r.message).toContain('--confirm 13');
      expect(!r.ok && r.quote?.amount).toBe(13);
    }
  });
  it('accepts the exact confirmed quote', () => {
    expect(checkBudget(cfg(), cells, 13)).toMatchObject({ ok: true, quote: { amount: 13, unit: 'u' } });
  });
});
