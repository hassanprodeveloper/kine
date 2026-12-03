import { describe, expect, it } from 'vitest';
import { cutsTilingProblem, type ShotCut } from '@kine/schema';
import { removeCut, resizeCut, splitLast, totalSec } from './shot-cuts';

const cut = (ord: number, startSec: number, endSec: number): ShotCut => ({ ord, startSec, endSec, framing: null, angle: null, move: null, action: `a${ord}`, dialogue: null, refs: [] });
const three = [cut(1, 0, 2), cut(2, 2, 5), cut(3, 5, 8)];

describe('shot cut helpers', () => {
  it('splitLast halves the last cut, rounded to 0.5 s', () => {
    const r = splitLast([cut(1, 0, 5)]);
    expect(r.map((c) => [c.ord, c.startSec, c.endSec])).toEqual([[1, 0, 2.5], [2, 2.5, 5]]);
    expect(cutsTilingProblem(r)).toBeNull();
    expect(totalSec(r)).toBe(5);
    expect(splitLast([cut(1, 0, 0.5)])).toHaveLength(1);
    expect(cutsTilingProblem(splitLast(three))).toBeNull();
  });
  it('removeCut merges into the previous cut, the first into the next', () => {
    const mid = removeCut(three, 1);
    expect(mid.map((c) => [c.ord, c.startSec, c.endSec])).toEqual([[1, 0, 5], [2, 5, 8]]);
    const first = removeCut(three, 0);
    expect(first.map((c) => [c.ord, c.startSec, c.endSec])).toEqual([[1, 0, 5], [2, 5, 8]]);
    expect(cutsTilingProblem(first)).toBeNull();
    expect(removeCut([cut(1, 0, 5)], 0)).toHaveLength(1);
  });
  it('resizeCut moves later cuts and changes the total by the delta', () => {
    const r = resizeCut(three, 0, 3);
    expect(r.map((c) => [c.startSec, c.endSec])).toEqual([[0, 3], [3, 6], [6, 9]]);
    expect(totalSec(r)).toBe(totalSec(three) + 1);
    expect(cutsTilingProblem(r)).toBeNull();
    expect(resizeCut(three, 2, 0.1)[2]!.endSec).toBe(5.5);
  });
});
