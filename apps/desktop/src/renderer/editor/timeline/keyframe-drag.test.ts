import { TICKS_PER_SECOND as S } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { dragKeyframeTime } from './keyframe-drag';

const base = { startTime: S, pxPerTick: 50 / S, fps: 24 as const, duration: 4 * S, playhead: null };
describe('dragKeyframeTime', () => {
  it('moves by the pointer delta and snaps to a frame', () => {
    expect(dragKeyframeTime({ ...base, deltaPx: 50 })).toBe(2 * S);
    expect(dragKeyframeTime({ ...base, deltaPx: 1 })).toBe(S); // 1 px = 2400 ticks, under half a frame
    expect(dragKeyframeTime({ ...base, deltaPx: 2 })).toBe(S + 5000);
  });
  it('clamps to the element', () => {
    expect(dragKeyframeTime({ ...base, deltaPx: -500 })).toBe(0);
    expect(dragKeyframeTime({ ...base, deltaPx: 5000 })).toBe(4 * S);
  });
  it('snaps to the playhead within 8 px, not beyond', () => {
    expect(dragKeyframeTime({ ...base, deltaPx: 47, playhead: 2 * S })).toBe(2 * S);
    expect(dragKeyframeTime({ ...base, deltaPx: 38, playhead: 2 * S })).not.toBe(2 * S);
  });
});
