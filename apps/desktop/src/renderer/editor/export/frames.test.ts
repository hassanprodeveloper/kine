import { TICKS_PER_SECOND } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { audioWindows, frameTicks } from './frames';

describe('frameTicks', () => {
  it.each([24, 25, 30] as const)('is exact at %i fps', (fps) => {
    expect(frameTicks(0, fps)).toBe(0);
    expect(frameTicks(fps, fps)).toBe(TICKS_PER_SECOND);
    expect(Number.isInteger(frameTicks(12345, fps))).toBe(true);
    expect(frameTicks(7, fps)).toBe((7 * TICKS_PER_SECOND) / fps);
  });
});

describe('audioWindows', () => {
  it('covers the duration with no gap or overlap', () => {
    for (const d of [1, 119999, 120000, 120001, 5 * 120000 + 4000]) {
      const w = audioWindows(d);
      expect(w[0]![0]).toBe(0);
      expect(w.at(-1)![1]).toBe(d);
      w.slice(1).forEach((x, i) => expect(x[0]).toBe(w[i]![1]));
    }
  });
  it('is empty for no duration and honours windowSec', () => {
    expect(audioWindows(0)).toEqual([]);
    expect(audioWindows(240000, 0.5)).toHaveLength(4);
  });
});
