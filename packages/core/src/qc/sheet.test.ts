import { describe, expect, it } from 'vitest';
import { contactSheetArgs, contactSheetTimes, keyMoments, reviewDirRel, stripArgs, stripTimes } from './sheet';

const f = (atMs: number | null) => ({ atMs });
describe('sheet times', () => {
  it('12 contact times inside the take, ascending', () => {
    const t = contactSheetTimes(3000);
    expect(t).toHaveLength(12);
    expect(t[0]).toBe(125);
    expect(t.every((x, i) => x >= 0 && x < 3000 && (i === 0 || x > t[i - 1]!))).toBe(true);
  });
  it('strip times step 0.2 s and clamp at both ends', () => {
    expect(stripTimes(2000, 5000)).toEqual([1600, 1800, 2000, 2200, 2400]);
    expect(stripTimes(100, 5000)).toEqual([0, 0, 100, 300, 500]);
    expect(stripTimes(4900, 5000)).toEqual([4500, 4700, 4900, 4999, 4999]);
  });
  it('key moments: cut starts (not the first), then findings, de-duplicated, capped at 4', () => {
    expect(keyMoments([0, 2, 4], [f(1000), f(null)], 6000)).toEqual([2000, 4000, 1000]);
    expect(keyMoments([0, 2], [f(2300), f(2600)], 6000)).toEqual([2000, 2600]);
    expect(keyMoments([0, 1, 2, 3, 4, 5], [f(5500)], 9000)).toEqual([1000, 2000, 3000, 4000]);
  });
  it('one cut and no findings gives one strip at the middle', () => {
    expect(keyMoments([0], [], 3000)).toEqual([1500]);
  });
  it('paths and args', () => {
    expect(reviewDirRel('S1_a', 'SH02', 'T9')).toBe('scenes/S1_a/SH02/review/T9');
    const a = contactSheetArgs('in.mp4', 'o.jpg', 3000);
    expect(a.filter((x) => x === '-i')).toHaveLength(12);
    expect(a.join(' ')).toContain('xstack=inputs=12');
    expect(stripArgs('in.mp4', 'o.jpg', 1000, 3000).join(' ')).toContain('xstack=inputs=5:layout=0_0|w0_0|w0+w0_0|w0+w0+w0_0|w0+w0+w0+w0_0');
  });
});
