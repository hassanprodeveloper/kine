// Keyframe edits: upsert, remove, retime, interpolation, split, shift, clamp. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/keyframes.ts, cut to flat channels; `shiftAnimations` is new (a start trim moves keys so they stay on their source frames, A-E7-9). Every function is pure and returns `undefined` when no channel is left.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { getDefaultLeftHandle, getDefaultRightHandle, solveBezierProgressForTime } from './bezier';
import { toAnimations } from './channel-data';
import { getChannelValueAtTime, normalizeChannel, normalizeDiscreteChannel, normalizeScalarChannel } from './interpolation';
import { isColorPath, isScalarChannel, type AnimationChannel, type AnimationInterpolation, type DiscreteChannel, type ElementAnimations, type ScalarChannel, type ScalarKey, type ScalarSegmentType } from './types';

const newId = (): string => globalThis.crypto.randomUUID();
const segmentOf = (i: AnimationInterpolation): ScalarSegmentType => (i === 'hold' ? 'step' : i);

export const cloneAnimations = (a: ElementAnimations | undefined): ElementAnimations | undefined => (a === undefined ? undefined : structuredClone(a));
export const getChannel = (a: ElementAnimations | undefined, path: string): AnimationChannel | undefined => a?.[path];

const withChannel = (a: ElementAnimations | undefined, path: string, channel: AnimationChannel | undefined): ElementAnimations | undefined => {
  const next: ElementAnimations = { ...(a ?? {}) };
  if (channel === undefined || channel.keys.length === 0) delete next[path];
  else next[path] = channel;
  return toAnimations(next);
};

/** Write a key at `time` (ticks from the element start): a key already there keeps its id and curve and takes the new value. Colour paths are discrete (hold). */
export function upsertKeyframe({ animations, path, time, value, interpolation, keyframeId }: { animations: ElementAnimations | undefined; path: string; time: number; value: number | string; interpolation?: AnimationInterpolation; keyframeId?: string }): ElementAnimations | undefined {
  const existing = animations?.[path];
  if (isColorPath(path) || typeof value === 'string') {
    const keys = [...((existing as DiscreteChannel | undefined)?.keys ?? [])];
    const at = keys.findIndex((k) => k.time === time || (keyframeId !== undefined && k.id === keyframeId));
    const key = { id: at >= 0 ? keys[at]!.id : (keyframeId ?? newId()), time, value: String(value) };
    if (at >= 0) keys[at] = key;
    else keys.push(key);
    return withChannel(animations, path, normalizeDiscreteChannel({ keys }));
  }
  const channel = (existing as ScalarChannel | undefined) ?? { keys: [] };
  const keys = [...channel.keys];
  const at = keys.findIndex((k) => k.time === time || (keyframeId !== undefined && k.id === keyframeId));
  if (at >= 0) {
    const prev = keys[at]!;
    keys[at] = { ...prev, time, value: value as number, ...(interpolation !== undefined ? { segmentToNext: segmentOf(interpolation) } : {}) };
  } else {
    keys.push({ id: keyframeId ?? newId(), time, value: value as number, segmentToNext: segmentOf(interpolation ?? 'linear'), tangentMode: 'auto' });
  }
  return withChannel(animations, path, normalizeScalarChannel({ ...channel, keys }));
}

export function removeKeyframe({ animations, path, keyframeId }: { animations: ElementAnimations | undefined; path: string; keyframeId: string }): ElementAnimations | undefined {
  const channel = animations?.[path];
  if (channel === undefined) return animations;
  return withChannel(animations, path, { ...channel, keys: channel.keys.filter((k) => k.id !== keyframeId) } as AnimationChannel);
}

/** Move a key to `time`; a key already there is replaced. */
export function retimeKeyframe({ animations, path, keyframeId, time }: { animations: ElementAnimations | undefined; path: string; keyframeId: string; time: number }): ElementAnimations | undefined {
  const channel = animations?.[path];
  if (channel === undefined || !channel.keys.some((k) => k.id === keyframeId)) return animations;
  const keys = channel.keys.filter((k) => k.id === keyframeId || k.time !== time).map((k) => (k.id === keyframeId ? { ...k, time } : k));
  return withChannel(animations, path, normalizeChannel({ ...channel, keys } as AnimationChannel));
}

/** Set the segment leaving a scalar key (linear, hold = step, bezier). Discrete channels always hold. */
export function setKeyframeInterpolation({ animations, path, keyframeId, interpolation }: { animations: ElementAnimations | undefined; path: string; keyframeId: string; interpolation: AnimationInterpolation }): ElementAnimations | undefined {
  const channel = animations?.[path];
  if (channel === undefined || !isScalarChannel(channel)) return animations;
  const keys = channel.keys.map((k) => (k.id === keyframeId ? { ...k, segmentToNext: segmentOf(interpolation) } : k));
  return withChannel(animations, path, { ...channel, keys });
}

type Pt = { x: number; y: number };
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function splitDiscrete(channel: DiscreteChannel, at: number, boundary: boolean): [DiscreteChannel | undefined, DiscreteChannel | undefined] {
  const ch = normalizeDiscreteChannel(channel);
  let left = ch.keys.filter((k) => k.time <= at);
  let right = ch.keys.filter((k) => k.time >= at).map((k) => ({ ...k, time: k.time - at }));
  if (boundary) {
    const value = getChannelValueAtTime(ch, at, ch.keys[0]!.value);
    if (!left.some((k) => k.time === at)) left = [...left, { id: newId(), time: at, value }];
    if (!right.some((k) => k.time === 0)) right = [{ id: newId(), time: 0, value }, ...right];
  }
  return [left.length ? { keys: left } : undefined, right.length ? { keys: right } : undefined];
}

function splitScalar(channel: ScalarChannel, at: number, boundary: boolean): [ScalarChannel | undefined, ScalarChannel | undefined] {
  const ch = normalizeScalarChannel(channel);
  const ext = ch.extrapolation === undefined ? {} : { extrapolation: ch.extrapolation };
  let left: ScalarKey[] = ch.keys.filter((k) => k.time <= at);
  let right: ScalarKey[] = ch.keys.filter((k) => k.time >= at).map((k) => ({ ...k, time: k.time - at }));
  const done = (): [ScalarChannel | undefined, ScalarChannel | undefined] => [left.length ? normalizeScalarChannel({ keys: left, ...ext }) : undefined, right.length ? normalizeScalarChannel({ keys: right, ...ext }) : undefined];
  if (boundary && left.length === 0) left = [{ ...ch.keys[0]!, id: newId(), time: at, leftHandle: undefined, rightHandle: undefined }]; // the value holds before the first key
  if (boundary && right.length === 0) right = [{ ...ch.keys[ch.keys.length - 1]!, id: newId(), time: 0, leftHandle: undefined, rightHandle: undefined }]; // and after the last
  if (!boundary || (left.some((k) => k.time === at) && right.some((k) => k.time === 0))) return done();
  for (let i = 0; i < ch.keys.length - 1; i++) {
    const l = ch.keys[i]!;
    const r = ch.keys[i + 1]!;
    if (!(at > l.time && at < r.time)) continue;
    const value = getChannelValueAtTime(ch, at, l.value);
    if (l.segmentToNext === 'bezier') {
      // de Casteljau at the curve parameter of the cut: both halves keep the exact curve.
      const rh = l.rightHandle ?? getDefaultRightHandle({ leftKey: l, rightKey: r });
      const lh = r.leftHandle ?? getDefaultLeftHandle({ leftKey: l, rightKey: r });
      const t = solveBezierProgressForTime({ time: at, leftKey: l, rightKey: r });
      const p0 = { x: l.time, y: l.value };
      const p1 = { x: l.time + rh.dt, y: l.value + rh.dv };
      const p2 = { x: r.time + lh.dt, y: r.value + lh.dv };
      const p3 = { x: r.time, y: r.value };
      const q0 = lerp(p0, p1, t);
      const q1 = lerp(p1, p2, t);
      const q2 = lerp(p2, p3, t);
      const r0 = lerp(q0, q1, t);
      const r1 = lerp(q1, q2, t);
      const s = lerp(r0, r1, t);
      left = [...ch.keys.filter((k) => k.time < at && k.id !== l.id), { ...l, rightHandle: { dt: Math.round(q0.x - p0.x), dv: q0.y - p0.y } }, { id: newId(), time: at, value, segmentToNext: 'bezier', tangentMode: l.tangentMode, leftHandle: { dt: Math.round(r0.x - s.x), dv: r0.y - s.y } }];
      right = [
        { id: newId(), time: 0, value, segmentToNext: 'bezier', tangentMode: l.tangentMode, rightHandle: { dt: Math.round(r1.x - s.x), dv: r1.y - s.y } },
        { ...r, time: r.time - at, leftHandle: { dt: Math.round(q2.x - p3.x), dv: q2.y - p3.y } },
        ...ch.keys.filter((k) => k.time > r.time).map((k) => ({ ...k, time: k.time - at })),
      ];
    } else {
      left = [...left, { id: newId(), time: at, value, segmentToNext: 'linear', tangentMode: 'auto' }];
      right = [{ id: newId(), time: 0, value, segmentToNext: l.segmentToNext, tangentMode: 'auto' }, ...right];
    }
    return done();
  }
  return done();
}

/** Split every channel at `splitTime` (ticks from the element start). The right part's keys are shifted to start at 0; a channel that spans the cut gets a key on both sides (unless `boundary` is false). */
export function splitAnimationsAtTime({ animations, splitTime, boundary = true }: { animations: ElementAnimations | undefined; splitTime: number; boundary?: boolean }): { left: ElementAnimations | undefined; right: ElementAnimations | undefined } {
  if (animations === undefined) return { left: undefined, right: undefined };
  const left: ElementAnimations = {};
  const right: ElementAnimations = {};
  for (const [path, channel] of Object.entries(animations)) {
    if (channel.keys.length === 0) continue;
    const [l, r] = isScalarChannel(channel) ? splitScalar(channel, splitTime, boundary) : splitDiscrete(channel, splitTime, boundary);
    if (l) left[path] = l;
    if (r) right[path] = r;
  }
  return { left: toAnimations(left), right: toAnimations(right) };
}

/** Keep keys up to `duration`, with a key on the end when a channel spans it. */
export function clampAnimationsToDuration({ animations, duration }: { animations: ElementAnimations | undefined; duration: number }): ElementAnimations | undefined {
  if (animations === undefined || duration <= 0) return undefined;
  return splitAnimationsAtTime({ animations, splitTime: duration }).left;
}

/** Move every key by `delta` ticks. A negative delta drops what falls before 0 and keeps the value at 0 as a key. */
export function shiftAnimations({ animations, delta }: { animations: ElementAnimations | undefined; delta: number }): ElementAnimations | undefined {
  if (animations === undefined || delta === 0) return animations;
  if (delta < 0) return splitAnimationsAtTime({ animations, splitTime: -delta }).right;
  const out: ElementAnimations = {};
  for (const [path, channel] of Object.entries(animations)) out[path] = { ...channel, keys: channel.keys.map((k) => ({ ...k, time: k.time + delta })) } as AnimationChannel;
  return toAnimations(out);
}
