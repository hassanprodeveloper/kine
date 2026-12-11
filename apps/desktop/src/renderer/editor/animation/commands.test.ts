import { TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../commands/types';
import { deleteKeyframes, moveKeyframe, setInterpolation, toggleElementKeyframes, toggleKeyframe } from './commands';
import { getElementKeyframes } from './keyframe-query';

const F = 5000; // one frame at 24 fps
const ctx = (currentTime = 0): EditContext => ({ fps: 24, currentTime, selectedIds: [] });
const text = (extra: Partial<EditorElement> = {}): EditorElement =>
  ({ id: 't', name: 't', type: 'text', content: 'x', startTime: S, duration: 4 * S, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', ...extra }) as EditorElement;
const project = (el: EditorElement = text()): EditorProject => {
  const p = emptyEditorProject();
  p.tracks.overlay = [{ id: 'o1', name: 'O', muted: false, hidden: false, elements: [el] }];
  return p;
};
const el = (p: EditorProject) => p.tracks.overlay[0]!.elements[0] as EditorElement & { animations?: Record<string, { keys: { id: string; time: number; value: number | string; segmentToNext?: string; tangentMode?: string }[] }>; opacity?: number };
const chan = (time: number, value: number, id = 'k') => ({ id, time, value, segmentToNext: 'linear', tangentMode: 'auto' });

describe('toggleKeyframe', () => {
  it('adds a key with the current value; the first key creates the channel', () => {
    const r = toggleKeyframe('t', 'opacity', 2 * F).apply(project(text({ opacity: 0.4 } as never)), ctx())!;
    expect(r.targets).toEqual(['t']);
    expect(el(r.project).animations!['opacity']!.keys.map((k) => [k.time, k.value])).toEqual([[2 * F, 0.4]]);
  });
  it('uses the resolved value when the path has a channel', () => {
    const p = project(text({ animations: { opacity: { keys: [chan(0, 0), chan(S, 1, 'b')] } } } as never));
    const r = toggleKeyframe('t', 'opacity', S / 2).apply(p, ctx())!;
    expect(getElementKeyframes(el(r.project).animations as never).map((k) => [k.time, k.value])).toEqual([[0, 0], [S / 2, 0.5], [S, 1]]);
  });
  it('removes the key at the frame; the last key deletes the channel', () => {
    const p = project(text({ animations: { opacity: { keys: [chan(2 * F, 0.4)] } } } as never));
    const r = toggleKeyframe('t', 'opacity', 2 * F).apply(p, ctx())!;
    expect(el(r.project).animations).toBeUndefined();
  });
  it('does nothing when the playhead is outside the element', () => {
    expect(toggleKeyframe('t', 'opacity', -F).apply(project(), ctx())).toBeNull();
    expect(toggleKeyframe('t', 'opacity', 4 * S).apply(project(), ctx())).toBeNull();
  });
});

describe('toggleElementKeyframes (K)', () => {
  it('toggles every animated path at the playhead in one command', () => {
    const p = project(text({ animations: { opacity: { keys: [chan(0, 0)] }, 'transform.x': { keys: [chan(0, 5, 'x')] } } } as never));
    const r = toggleElementKeyframes('t').apply(p, ctx(S + F))!;
    expect(getElementKeyframes(el(r.project).animations as never).filter((k) => k.time === F)).toHaveLength(2);
    const back = toggleElementKeyframes('t').apply(r.project, ctx(S + F))!;
    expect(getElementKeyframes(el(back.project).animations as never).filter((k) => k.time === F)).toHaveLength(0);
  });
  it('is null with nothing animated', () => {
    expect(toggleElementKeyframes('t').apply(project(), ctx(S))).toBeNull();
  });
});

describe('moveKeyframe', () => {
  const p = project(text({ animations: { opacity: { keys: [chan(0, 0, 'a'), chan(S, 1, 'b')] } } } as never));
  it('moves to a frame and snaps', () => {
    const r = moveKeyframe('t', 'opacity', 'b', S + 7000).apply(p, ctx())!;
    expect(el(r.project).animations!['opacity']!.keys.find((k) => k.id === 'b')!.time).toBe(S + F);
  });
  it('clamps to the element', () => {
    const r = moveKeyframe('t', 'opacity', 'b', 9 * S).apply(p, ctx())!;
    expect(el(r.project).animations!['opacity']!.keys.find((k) => k.id === 'b')!.time).toBe(4 * S);
  });
  it('refuses an occupied frame and a no-op', () => {
    expect(moveKeyframe('t', 'opacity', 'b', 0).apply(p, ctx())).toBeNull();
    expect(moveKeyframe('t', 'opacity', 'b', S).apply(p, ctx())).toBeNull();
  });
});

describe('deleteKeyframes and setInterpolation', () => {
  const p = project(text({ animations: { opacity: { keys: [chan(0, 0, 'a'), chan(S, 1, 'b')] }, 'transform.x': { keys: [chan(0, 3, 'c')] } } } as never));
  it('deletes refs across channels in one command', () => {
    const r = deleteKeyframes([{ elementId: 't', path: 'opacity', keyId: 'a' }, { elementId: 't', path: 'transform.x', keyId: 'c' }]).apply(p, ctx())!;
    expect(Object.keys(el(r.project).animations!)).toEqual(['opacity']);
    expect(r.targets).toEqual(['t']);
  });
  it('sets hold, linear and bezier (auto tangents)', () => {
    const ref = [{ elementId: 't', path: 'opacity', keyId: 'a' }];
    const hold = setInterpolation(ref, 'hold').apply(p, ctx())!;
    expect(el(hold.project).animations!['opacity']!.keys[0]!.segmentToNext).toBe('step');
    const bez = setInterpolation(ref, 'bezier').apply(p, ctx())!;
    expect(el(bez.project).animations!['opacity']!.keys[0]).toMatchObject({ segmentToNext: 'bezier', tangentMode: 'auto' });
    expect(setInterpolation(ref, 'linear').apply(p, ctx())!.project).toEqual(p);
  });
});
