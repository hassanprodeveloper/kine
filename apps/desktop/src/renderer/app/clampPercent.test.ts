import { describe, expect, it } from 'vitest';
import { clampPercent } from './clampPercent';

describe('clampPercent (DL-94)', () => {
  it('clamps to 0–100', () => {
    expect([-10, 0, 50, 100, 140, Number.NaN].map(clampPercent)).toEqual([0, 0, 50, 100, 100, 0]);
  });
});
