// Tests for the retime maths (E5-T04a, A-E5-6, A-E5-7). Upstream: retime/rate.ts, retime/resolve.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND as S, ticksPerFrame } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { clampRate, durationForRate, rateOf, sourceAt, sourceSpan } from './retime';

const el = (rate?: number, duration = 2 * S) => ({ startTime: S, duration, trimStart: S, ...(rate === undefined ? {} : { retime: { rate } }) });

describe('retime maths', () => {
  it('rateOf: absent is 1', () => {
    expect(rateOf(el())).toBe(1);
    expect(rateOf(el(2))).toBe(2);
  });
  it('clampRate: 0.01..5, bad values are 1', () => {
    expect(clampRate(0.001)).toBe(0.01);
    expect(clampRate(9)).toBe(5);
    expect(clampRate(Number.NaN)).toBe(1);
    expect(clampRate(Infinity)).toBe(1);
    expect(clampRate(0)).toBe(1);
    expect(clampRate(-2)).toBe(1);
    expect(clampRate(1.5)).toBe(1.5);
  });
  it('sourceAt: rate 2 doubles the source step, 0.5 halves it', () => {
    expect(sourceAt(el(), 2 * S)).toBe(2 * S);
    expect(sourceAt(el(2), 2 * S)).toBe(S + 2 * S);
    expect(sourceAt(el(0.5), 3 * S)).toBe(S + S);
  });
  it('sourceSpan and durationForRate: rate 2 halves the duration, 0.5 doubles it', () => {
    expect(sourceSpan(el(2, S))).toBe(2 * S);
    expect(durationForRate(el(), 2, 24)).toBe(S);
    expect(durationForRate(el(), 0.5, 24)).toBe(4 * S);
  });
  it('round trip 1 → 2 → 1 restores the duration within a frame', () => {
    const d2 = durationForRate(el(), 2, 24);
    const back = durationForRate(el(2, d2), 1, 24);
    expect(Math.abs(back - 2 * S)).toBeLessThanOrEqual(ticksPerFrame(24));
  });
  it('durationForRate is a whole number of frames and at least one frame', () => {
    expect(durationForRate(el(1, 1000), 5, 24)).toBe(ticksPerFrame(24));
    expect(durationForRate(el(), 1.7, 24) % ticksPerFrame(24)).toBe(0);
  });
});
