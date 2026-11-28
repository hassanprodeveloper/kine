import { describe, expect, it } from 'vitest';
import { isLowDetail, LOD_ZOOM } from './lod';

describe('level of detail (C7)', () => {
  it('is low detail strictly below 40% zoom', () => {
    expect(LOD_ZOOM).toBe(0.4);
    expect([isLowDetail(0.1), isLowDetail(0.39), isLowDetail(0.4), isLowDetail(1)]).toEqual([true, true, false, false]);
  });
});
