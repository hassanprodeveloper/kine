// Tests for group resize (E3-T03a, A-E3-11). Upstream: timeline/group-resize/*.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND as S } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { computeGroupResize } from './compute-resize';
import type { ResizeMember } from './types';

const m = (id: string, o: Partial<ResizeMember> = {}): ResizeMember => ({ id, type: 'video', startTime: 10 * S, duration: 4 * S, trimStart: S, trimEnd: S, leftNeighborBound: null, rightNeighborBound: null, ...o });
const one = (r: ReturnType<typeof computeGroupResize>) => r.updates[0]!;

describe('computeGroupResize', () => {
  it('trims the left edge: start, duration and trimStart move together', () => {
    const r = computeGroupResize({ members: [m('a')], side: 'left', deltaTime: S, fps: 24 });
    expect(r.deltaTime).toBe(S);
    expect(one(r)).toMatchObject({ id: 'a', startTime: 11 * S, duration: 3 * S, trimStart: 2 * S, trimEnd: S });
  });
  it('rate 2: a timeline delta is twice as many source ticks', () => {
    const l = computeGroupResize({ members: [m('a', { rate: 2 })], side: 'left', deltaTime: S / 2, fps: 24 });
    expect(one(l)).toMatchObject({ startTime: 10.5 * S, duration: 3.5 * S, trimStart: 2 * S });
    const r = computeGroupResize({ members: [m('a', { rate: 2 })], side: 'right', deltaTime: -S / 2, fps: 24 });
    expect(one(r)).toMatchObject({ duration: 3.5 * S, trimEnd: 2 * S });
    expect(computeGroupResize({ members: [m('a', { rate: 2 })], side: 'right', deltaTime: 5 * S, fps: 24 }).deltaTime).toBe(S / 2);
  });
  it('trims the right edge: duration shrinks, trimEnd grows', () => {
    const r = computeGroupResize({ members: [m('a')], side: 'right', deltaTime: -S, fps: 24 });
    expect(one(r)).toMatchObject({ startTime: 10 * S, duration: 3 * S, trimStart: S, trimEnd: 2 * S });
  });
  it('a video cannot extend beyond its source, an image can', () => {
    expect(computeGroupResize({ members: [m('a')], side: 'right', deltaTime: 5 * S, fps: 24 }).deltaTime).toBe(S);
    expect(computeGroupResize({ members: [m('a')], side: 'left', deltaTime: -5 * S, fps: 24 }).deltaTime).toBe(-S);
    const img = m('i', { type: 'image', trimStart: 0, trimEnd: 0 });
    const r = computeGroupResize({ members: [img], side: 'right', deltaTime: 5 * S, fps: 24 });
    expect(one(r)).toMatchObject({ duration: 9 * S, trimEnd: 0 });
  });
  it('stops at the neighbour and at time 0', () => {
    const img = (o: Partial<ResizeMember>) => m('i', { type: 'image', trimStart: 0, trimEnd: 0, ...o });
    expect(computeGroupResize({ members: [img({ rightNeighborBound: 15 * S })], side: 'right', deltaTime: 5 * S, fps: 24 }).deltaTime).toBe(S);
    expect(computeGroupResize({ members: [img({ leftNeighborBound: 9 * S })], side: 'left', deltaTime: -5 * S, fps: 24 }).deltaTime).toBe(-S);
    expect(computeGroupResize({ members: [img({ startTime: 2 * S })], side: 'left', deltaTime: -5 * S, fps: 24 }).deltaTime).toBe(-2 * S);
  });
  it('keeps at least one frame and aligns to frames', () => {
    const img = m('i', { type: 'image', trimStart: 0, trimEnd: 0 });
    expect(computeGroupResize({ members: [img], side: 'right', deltaTime: -99 * S, fps: 24 }).deltaTime).toBe(-4 * S + 5000);
    expect(computeGroupResize({ members: [img], side: 'left', deltaTime: 99 * S, fps: 24 }).deltaTime).toBe(4 * S - 5000);
    expect(computeGroupResize({ members: [img], side: 'right', deltaTime: 7000, fps: 24 }).deltaTime).toBe(5000);
  });
  it('a group moves by one shared clamped delta', () => {
    const a = m('a', { trimEnd: 3 * S });
    const b = m('b', { trimEnd: S / 2, startTime: 20 * S });
    const r = computeGroupResize({ members: [a, b], side: 'right', deltaTime: 2 * S, fps: 24 });
    expect(r.deltaTime).toBe(S / 2);
    expect(r.updates.map((u) => u.duration)).toEqual([4.5 * S, 4.5 * S]);
  });
});
