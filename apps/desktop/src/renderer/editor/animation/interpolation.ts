// Channel evaluation. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/interpolation.ts: step / linear / bezier segments, hold or linear extrapolation, discrete channels hold. Times are ticks relative to the element start.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { getBezierPoint, getDefaultLeftHandle, getDefaultRightHandle, solveBezierProgressForTime } from './bezier';
import { isScalarChannel, type AnimationChannel, type AnimationInterpolation, type DiscreteChannel, type ScalarChannel, type ScalarKey, type ScalarSegmentType } from './types';

const clampHandleRight = (h: ScalarKey['rightHandle'], l: ScalarKey, r: ScalarKey) =>
  h === undefined ? undefined : { dt: Math.min(Math.max(1, r.time - l.time), Math.max(0, h.dt)), dv: h.dv };
const clampHandleLeft = (h: ScalarKey['leftHandle'], l: ScalarKey, r: ScalarKey) =>
  h === undefined ? undefined : { dt: Math.max(-Math.max(1, r.time - l.time), Math.min(0, h.dt)), dv: h.dv };

/** Sorted by time, handles kept inside their segment, no handle on the open side of the first or last key. */
export function normalizeScalarChannel(channel: ScalarChannel): ScalarChannel {
  const sorted = [...channel.keys].sort((a, b) => a.time - b.time);
  const keys = sorted.map((key, i): ScalarKey => {
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const rest = { ...key };
    delete rest.leftHandle;
    delete rest.rightHandle;
    const leftHandle = prev ? clampHandleLeft(key.leftHandle, prev, key) : undefined;
    const rightHandle = next ? clampHandleRight(key.rightHandle, key, next) : undefined;
    return { ...rest, ...(leftHandle ? { leftHandle } : {}), ...(rightHandle ? { rightHandle } : {}) };
  });
  return { ...channel, keys };
}

export const normalizeDiscreteChannel = (channel: DiscreteChannel): DiscreteChannel => ({ ...channel, keys: [...channel.keys].sort((a, b) => a.time - b.time) });

export function normalizeChannel(channel: ScalarChannel): ScalarChannel;
export function normalizeChannel(channel: DiscreteChannel): DiscreteChannel;
export function normalizeChannel(channel: AnimationChannel): AnimationChannel;
export function normalizeChannel(channel: AnimationChannel): AnimationChannel {
  return isScalarChannel(channel) ? normalizeScalarChannel(channel) : normalizeDiscreteChannel(channel);
}

function extrapolate(mode: 'hold' | 'linear', edge: ScalarKey, neighbor: ScalarKey | undefined, time: number): number {
  if (mode === 'hold' || neighbor === undefined) return edge.value;
  const span = neighbor.time - edge.time;
  return span === 0 ? edge.value : edge.value + ((time - edge.time) / span) * (neighbor.value - edge.value);
}

export const getScalarSegmentInterpolation = (segment: ScalarSegmentType): AnimationInterpolation => (segment === 'step' ? 'hold' : segment);

export function getScalarChannelValueAtTime(channel: ScalarChannel | undefined, time: number, fallback: number): number {
  if (channel === undefined || channel.keys.length === 0) return fallback;
  const { keys, extrapolation } = normalizeScalarChannel(channel);
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;
  if (time < first.time) return extrapolate(extrapolation?.before ?? 'hold', first, keys[1], time);
  if (time <= first.time) return first.value;
  if (time > last.time) return extrapolate(extrapolation?.after ?? 'hold', last, keys[keys.length - 2], time);
  if (time >= last.time) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const l = keys[i]!;
    const r = keys[i + 1]!;
    if (time === r.time) return r.value;
    if (time < l.time || time > r.time) continue;
    if (l.segmentToNext === 'step') return l.value;
    const progress = Math.min(1, Math.max(0, (time - l.time) / (r.time - l.time)));
    if (l.segmentToNext === 'linear') return l.value + (r.value - l.value) * progress;
    const rh = l.rightHandle ?? getDefaultRightHandle({ leftKey: l, rightKey: r });
    const lh = r.leftHandle ?? getDefaultLeftHandle({ leftKey: l, rightKey: r });
    const p = solveBezierProgressForTime({ time, leftKey: l, rightKey: r });
    return getBezierPoint({ progress: p, p0: l.value, p1: l.value + rh.dv, p2: r.value + lh.dv, p3: r.value });
  }
  return last.value;
}

export function getDiscreteChannelValueAtTime<T extends string>(channel: DiscreteChannel | undefined, time: number, fallback: T): string {
  if (channel === undefined || channel.keys.length === 0) return fallback;
  let current: string = fallback;
  for (const key of normalizeDiscreteChannel(channel).keys) {
    if (time < key.time) break;
    current = key.value;
  }
  return current;
}

/** `valueAt`: a number fallback reads a scalar channel, a string fallback a discrete one. */
export function getChannelValueAtTime(channel: AnimationChannel | undefined, time: number, fallback: number): number;
export function getChannelValueAtTime(channel: AnimationChannel | undefined, time: number, fallback: string): string;
export function getChannelValueAtTime(channel: AnimationChannel | undefined, time: number, fallback: number | string): number | string {
  if (channel === undefined || channel.keys.length === 0) return fallback;
  if (typeof fallback === 'number') return isScalarChannel(channel) ? getScalarChannelValueAtTime(channel, time, fallback) : fallback;
  return isScalarChannel(channel) ? fallback : getDiscreteChannelValueAtTime(channel, time, fallback);
}

export const valueAt = getChannelValueAtTime;
