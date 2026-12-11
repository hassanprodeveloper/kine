import { EditorAnimationsSchema, identityTransform, defaultTextStyle, type EditorEffect } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { clampAnimationsToDuration, getChannelValueAtTime, getElementKeyframes, removeKeyframe, resolveAnimated, retimeKeyframe, setAnimatedProperty, setKeyframeInterpolation, shiftAnimations, splitAnimationsAtTime, upsertKeyframe, valueAt, type ElementAnimations, type ScalarKey } from './index';

const RED = ['#', 'ff0000'].join('');
const GREEN = ['#', '00ff00'].join('');
const WHITE = ['#', 'ffffff'].join('');
const NAVY = ['#', '112233'].join('');
const S = 120_000;
const FPS = 24 as const;
const scalar = (id: string, time: number, value: number, seg: 'step' | 'linear' | 'bezier' = 'linear'): ScalarKey => ({ id, time, value, segmentToNext: seg, tangentMode: 'auto' });
const ch = (...keys: ScalarKey[]) => ({ keys });

describe('valueAt', () => {
  it('linear between keys, hold outside', () => {
    const c = ch(scalar('a', 0, 0), scalar('b', S, 1));
    expect(valueAt(c, S / 2, 9)).toBe(0.5);
    expect(valueAt(c, -5, 9)).toBe(0);
    expect(valueAt(c, 5 * S, 9)).toBe(1);
  });
  it('step holds the left value until the next key', () => {
    const c = ch(scalar('a', 0, 0, 'step'), scalar('b', S, 1));
    expect(valueAt(c, S - 1, 9)).toBe(0);
    expect(valueAt(c, S, 9)).toBe(1);
  });
  it('bezier differs from linear mid-segment and hits the keys', () => {
    const c = ch({ ...scalar('a', 0, 0, 'bezier'), rightHandle: { dt: S / 2, dv: 0 } }, { ...scalar('b', S, 1), leftHandle: { dt: -S / 10, dv: 0 } });
    const mid = valueAt(c, S / 4, 9);
    expect(mid).not.toBeCloseTo(0.25, 2);
    expect(valueAt(c, 0, 9)).toBe(0);
    expect(valueAt(c, S, 9)).toBe(1);
  });
  it('default bezier handles give an eased curve through both keys', () => {
    const c = ch(scalar('a', 0, 0, 'bezier'), scalar('b', S, 3));
    expect(valueAt(c, S / 2, 9)).toBeCloseTo(1.5, 3);
  });
  it('linear extrapolation continues the end segment', () => {
    const c = { ...ch(scalar('a', 0, 0), scalar('b', S, 1)), extrapolation: { before: 'linear' as const, after: 'linear' as const } };
    expect(valueAt(c, 2 * S, 9)).toBe(2);
    expect(valueAt(c, -S, 9)).toBe(-1);
  });
  it('colours hold the last key passed; fallback before the first', () => {
    const c = { keys: [{ id: 'a', time: S, value: RED }, { id: 'b', time: 2 * S, value: GREEN }] };
    expect(getChannelValueAtTime(c, 0, WHITE)).toBe(WHITE);
    expect(getChannelValueAtTime(c, S + 1, WHITE)).toBe(RED);
    expect(getChannelValueAtTime(c, 3 * S, WHITE)).toBe(GREEN);
  });
  it('no channel reads the fallback', () => expect(valueAt(undefined, 5, 7)).toBe(7));
});

describe('edits', () => {
  it('upsert replaces a key at the same time and keeps its id', () => {
    let a = upsertKeyframe({ animations: undefined, path: 'opacity', time: 0, value: 0 });
    const id = a!.opacity!.keys[0]!.id;
    a = upsertKeyframe({ animations: a, path: 'opacity', time: 0, value: 0.4 });
    expect(a!.opacity!.keys).toHaveLength(1);
    expect(a!.opacity!.keys[0]).toMatchObject({ id, value: 0.4 });
    expect(EditorAnimationsSchema.safeParse(a).success).toBe(true);
  });
  it('colour paths make discrete channels that the schema accepts', () => {
    const a = upsertKeyframe({ animations: undefined, path: 'style.color', time: 0, value: NAVY });
    expect(EditorAnimationsSchema.safeParse(a).success).toBe(true);
  });
  it('remove drops the channel with its last key; retime replaces a key at the target', () => {
    let a = upsertKeyframe({ animations: undefined, path: 'opacity', time: 0, value: 0 });
    a = upsertKeyframe({ animations: a, path: 'opacity', time: S, value: 1 });
    const [k0, k1] = a!.opacity!.keys;
    const r = retimeKeyframe({ animations: a, path: 'opacity', keyframeId: k1!.id, time: 0 });
    expect(r!.opacity!.keys.map((k) => k.id)).toEqual([k1!.id]);
    expect(removeKeyframe({ animations: removeKeyframe({ animations: a, path: 'opacity', keyframeId: k0!.id }), path: 'opacity', keyframeId: k1!.id })).toBeUndefined();
  });
  it('interpolation: hold sets a step segment', () => {
    let a = upsertKeyframe({ animations: undefined, path: 'opacity', time: 0, value: 0 });
    a = upsertKeyframe({ animations: a, path: 'opacity', time: S, value: 1 });
    a = setKeyframeInterpolation({ animations: a, path: 'opacity', keyframeId: a!.opacity!.keys[0]!.id, interpolation: 'hold' });
    expect(getElementKeyframes(a)[0]!.interpolation).toBe('hold');
    expect(valueAt(a!.opacity, S / 2, 9)).toBe(0);
  });
});

const fade: ElementAnimations = { opacity: ch(scalar('a', 0, 0), scalar('b', 2 * S, 1)) };

describe('split, shift, clamp', () => {
  it('split inserts a key at the cut and shifts the right part to 0', () => {
    const { left, right } = splitAnimationsAtTime({ animations: fade, splitTime: S });
    expect(left!.opacity!.keys.map((k) => [k.time, k.value])).toEqual([[0, 0], [S, 0.5]]);
    expect(right!.opacity!.keys.map((k) => [k.time, k.value])).toEqual([[0, 0.5], [S, 1]]);
    expect(EditorAnimationsSchema.safeParse(left).success && EditorAnimationsSchema.safeParse(right).success).toBe(true);
  });
  it('split of a bezier segment keeps the curve on both halves', () => {
    const a: ElementAnimations = { opacity: ch(scalar('a', 0, 0, 'bezier'), scalar('b', 2 * S, 1)) };
    const { left, right } = splitAnimationsAtTime({ animations: a, splitTime: S });
    for (const t of [S / 4, S / 2, (3 * S) / 4]) {
      expect(valueAt(left!.opacity, t, 9)).toBeCloseTo(valueAt(a.opacity, t, 9), 2);
      expect(valueAt(right!.opacity, t, 9)).toBeCloseTo(valueAt(a.opacity, S + t, 9), 2);
    }
  });
  it('split of a colour channel holds the value on both sides', () => {
    const a: ElementAnimations = { 'style.color': { keys: [{ id: 'a', time: 0, value: RED }, { id: 'b', time: 2 * S, value: GREEN }] } };
    const { left, right } = splitAnimationsAtTime({ animations: a, splitTime: S });
    expect(left!['style.color']!.keys.map((k) => k.time)).toEqual([0, S]);
    expect(right!['style.color']!.keys.map((k) => [k.time, k.value])).toEqual([[0, RED], [S, GREEN]]);
  });
  it('a cut past the last key keeps its value on the right part (no jump back to the base)', () => {
    const { left, right } = splitAnimationsAtTime({ animations: fade, splitTime: 3 * S });
    expect(left!.opacity!.keys).toHaveLength(2);
    expect(valueAt(right!.opacity, 0, 9)).toBe(1);
  });
  it('clamping before the first key keeps the first value', () => {
    const a: ElementAnimations = { opacity: ch(scalar('a', S, 0.3), scalar('b', 2 * S, 1)) };
    expect(valueAt(clampAnimationsToDuration({ animations: a, duration: S / 2 })!.opacity, S / 2, 9)).toBe(0.3);
  });
  it('shift by a negative delta keeps keys on their frames and a key at 0', () => {
    const s = shiftAnimations({ animations: fade, delta: -S / 2 });
    expect(s!.opacity!.keys.map((k) => [k.time, k.value])).toEqual([[0, 0.25], [1.5 * S, 1]]);
  });
  it('shift by a positive delta moves every key later', () => {
    expect(shiftAnimations({ animations: fade, delta: S })!.opacity!.keys.map((k) => k.time)).toEqual([S, 3 * S]);
  });
  it('clamp cuts at the duration with a boundary key', () => {
    expect(clampAnimationsToDuration({ animations: fade, duration: S })!.opacity!.keys.map((k) => [k.time, k.value])).toEqual([[0, 0], [S, 0.5]]);
    expect(clampAnimationsToDuration({ animations: fade, duration: 3 * S })!.opacity!.keys).toHaveLength(2);
  });
});

const blur = (intensity: number): EditorEffect => ({ id: 'fx1', type: 'blur', params: { intensity }, enabled: true });
const el = { transform: identityTransform(), opacity: 0.8, style: defaultTextStyle(), params: { radius: 10, label: 'x' }, effects: [blur(20)] };

describe('resolveAnimated and setAnimatedProperty', () => {
  it('base values where no channel', () => {
    const r = resolveAnimated(el, S);
    expect(r.transform).toEqual(identityTransform());
    expect(r.opacity).toBe(0.8);
    expect(r.effects![0]!.params.intensity).toBe(20);
  });
  const paths: Array<[string, ElementAnimations, (r: ReturnType<typeof resolveAnimated>) => unknown, unknown]> = [
    ['transform.x', { 'transform.x': ch(scalar('a', 0, 0), scalar('b', S, 100)) }, (r) => r.transform.x, 50],
    ['transform.y', { 'transform.y': ch(scalar('a', 0, 0), scalar('b', S, 100)) }, (r) => r.transform.y, 50],
    ['transform.scaleX', { 'transform.scaleX': ch(scalar('a', 0, 1), scalar('b', S, 3)) }, (r) => r.transform.scaleX, 2],
    ['transform.scaleY', { 'transform.scaleY': ch(scalar('a', 0, 1), scalar('b', S, 3)) }, (r) => r.transform.scaleY, 2],
    ['transform.rotate', { 'transform.rotate': ch(scalar('a', 0, 0), scalar('b', S, 90)) }, (r) => r.transform.rotate, 45],
    ['opacity', { opacity: ch(scalar('a', 0, 0), scalar('b', S, 1)) }, (r) => r.opacity, 0.5],
    ['style.color', { 'style.color': { keys: [{ id: 'a', time: 0, value: RED }] } }, (r) => r.style!.color, RED],
    ['style.background.color', { 'style.background.color': { keys: [{ id: 'a', time: 0, value: GREEN }] } }, (r) => r.style!.background.color, GREEN],
    ['style.background.paddingX', { 'style.background.paddingX': ch(scalar('a', 0, 0), scalar('b', S, 10)) }, (r) => r.style!.background.paddingX, 5],
    ['style.background.paddingY', { 'style.background.paddingY': ch(scalar('a', 0, 0), scalar('b', S, 10)) }, (r) => r.style!.background.paddingY, 5],
    ['style.background.offsetX', { 'style.background.offsetX': ch(scalar('a', 0, 0), scalar('b', S, 10)) }, (r) => r.style!.background.offsetX, 5],
    ['style.background.offsetY', { 'style.background.offsetY': ch(scalar('a', 0, 0), scalar('b', S, 10)) }, (r) => r.style!.background.offsetY, 5],
    ['style.background.cornerRadius', { 'style.background.cornerRadius': ch(scalar('a', 0, 0), scalar('b', S, 10)) }, (r) => r.style!.background.cornerRadius, 5],
    ['params.radius', { 'params.radius': ch(scalar('a', 0, 0), scalar('b', S, 100)) }, (r) => r.params!.radius, 50],
    ['effects.fx1.params.intensity', { 'effects.fx1.params.intensity': ch(scalar('a', 0, 0), scalar('b', S, 100)) }, (r) => r.effects![0]!.params.intensity, 50],
  ];
  it.each(paths)('%s resolves', (_p, animations, read, want) => {
    expect(EditorAnimationsSchema.safeParse(animations).success).toBe(true);
    expect(read(resolveAnimated({ ...el, animations }, S / 2))).toBe(want);
  });
  it('set with a channel writes a frame-snapped key and leaves the base', () => {
    const base = { ...el, animations: fade };
    const next = setAnimatedProperty(base, 'opacity', 0.3, 5000 + 7, FPS);
    expect(next.opacity).toBe(0.8);
    expect(next.animations!.opacity!.keys.map((k) => k.time)).toEqual([0, 5000, 2 * S]);
    expect(next.animations!.opacity!.keys[1]!.value).toBe(0.3);
  });
  it('set without a channel changes the base value (every kind of path)', () => {
    expect(setAnimatedProperty(el, 'opacity', 0.3, 0).opacity).toBe(0.3);
    expect(setAnimatedProperty(el, 'transform.x', 12, 0).transform.x).toBe(12);
    expect(setAnimatedProperty(el, 'style.background.paddingX', 4, 0).style.background.paddingX).toBe(4);
    expect(setAnimatedProperty(el, 'params.radius', 4, 0).params.radius).toBe(4);
    expect(setAnimatedProperty(el, 'effects.fx1.params.intensity', 44, 0).effects[0]!.params.intensity).toBe(44);
    expect(el.opacity).toBe(0.8);
  });
});
