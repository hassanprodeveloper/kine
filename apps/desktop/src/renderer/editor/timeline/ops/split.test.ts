// Tests for the split command (E3-T03a, A-E3-10). Upstream: commands/timeline/element/split-elements.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { EditorProjectSchema, TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../../commands/types';
import { splitCommand } from './split';

const ctx = (selectedIds: string[] = [], currentTime = 0): EditContext => ({ fps: 24, currentTime, selectedIds });
const base = (id: string, startTime: number, duration: number) => ({ id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const });
const video = (id: string, startTime: number, duration: number, extra: Partial<EditorElement> = {}): EditorElement =>
  ({ ...base(id, startTime, duration), type: 'video', assetId: 'x', muted: false, source: { shotId: 's', cardId: 'c', takeId: 't', assetId: 'x' }, ...extra }) as EditorElement;
function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [video('a', 0, 4 * S, { trimStart: S, trimEnd: 2 * S }), { ...base('ph', 4 * S, 4 * S), type: 'placeholder', shotId: 's', sceneId: 'sc' }];
  p.tracks.overlay = [{ id: 'o1', name: 'O', muted: false, hidden: false, elements: [video('b', S, 4 * S)] }];
  return p;
}

describe('splitCommand', () => {
  it('rate 2: a split 1 s in moves the source in by 2 s', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[0]!, { retime: { rate: 2 }, trimStart: 0, trimEnd: 0 });
    const r = splitCommand({ at: S, keep: 'both' }).apply(p, ctx(['a']))!;
    const [l, rt] = r.project.tracks.main.elements as Extract<EditorElement, { type: 'video' }>[];
    expect(rt!.trimStart - l!.trimStart).toBe(2 * S);
    expect(l!.trimEnd).toBe(2 * 3 * S);
  });
  it('splits a trimmed clip into abutting parts and keeps source', () => {
    const r = splitCommand({ at: S, keep: 'both' }).apply(project(), ctx(['a']))!;
    const [l, rt] = r.project.tracks.main.elements as Extract<EditorElement, { type: 'video' }>[];
    expect(l!.id).toBe('a');
    expect(rt!.id).toBe('a-2');
    expect(l!.duration + rt!.duration).toBe(4 * S);
    expect([l!.startTime, l!.trimStart, l!.trimEnd, l!.duration]).toEqual([0, S, 2 * S + 3 * S, S]);
    expect([rt!.startTime, rt!.trimStart, rt!.trimEnd, rt!.duration]).toEqual([S, 2 * S, 2 * S, 3 * S]);
    // source ranges abut: left ends where right begins
    expect(l!.trimStart + l!.duration).toBe(rt!.trimStart);
    expect(rt!.source).toEqual(l!.source);
    expect(r.targets).toEqual(['a', 'a-2']);
    expect(r.selection).toEqual(['a', 'a-2']);
    expect(() => EditorProjectSchema.parse(r.project)).not.toThrow();
  });
  it('both parts become origin user', () => {
    const r = splitCommand({ at: S, keep: 'both' }).apply(project(), ctx(['a']))!;
    expect(project().tracks.main.elements[0]!.origin).toBe('auto');
    expect(r.project.tracks.main.elements.slice(0, 2).map((e) => e.origin)).toEqual(['user', 'user']);
    expect(() => EditorProjectSchema.parse(r.project)).not.toThrow();
  });
  it('with no selection splits every unlocked element under the playhead on visible tracks', () => {
    const p = project();
    const r = splitCommand({ at: 2 * S, keep: 'both' }).apply(p, ctx())!;
    expect(r.project.tracks.main.elements.map((e) => e.id)).toEqual(['a', 'a-2', 'ph']);
    expect(r.project.tracks.overlay[0]!.elements.map((e) => e.id)).toEqual(['b', 'b-2']);
    p.tracks.overlay[0]!.hidden = true;
    const h = splitCommand({ at: 2 * S, keep: 'both' }).apply(p, ctx())!;
    expect(h.project.tracks.overlay[0]!.elements.map((e) => e.id)).toEqual(['b']);
  });
  it('skips placeholders and edges within one frame', () => {
    expect(splitCommand({ at: 5 * S, keep: 'both' }).apply(project(), ctx(['ph']))).toBeNull();
    expect(splitCommand({ at: 1000, keep: 'both' }).apply(project(), ctx(['a']))).toBeNull();
    expect(splitCommand({ at: 5000, keep: 'both' }).apply(project(), ctx(['a']))).not.toBeNull();
    expect(splitCommand({ at: 4 * S - 1000, keep: 'both' }).apply(project(), ctx(['a']))).toBeNull();
    expect(splitCommand({ at: 0, keep: 'both' }).apply(project(), ctx(['a']))).toBeNull();
  });
  it('frame-snaps the split point', () => {
    const r = splitCommand({ at: S + 100, keep: 'both' }).apply(project(), ctx(['a']))!;
    expect(r.project.tracks.main.elements[1]!.startTime).toBe(S);
  });
  it('uses the smallest unused id suffix', () => {
    const one = splitCommand({ at: S, keep: 'both' }).apply(project(), ctx(['a']))!;
    const two = splitCommand({ at: S / 2, keep: 'both' }).apply(one.project, ctx(['a']))!;
    expect(two.project.tracks.main.elements.map((e) => e.id)).toEqual(['a', 'a-3', 'a-2', 'ph']);
  });
  it('left and right remove one side and keep the other in place', () => {
    const l = splitCommand({ at: S, keep: 'left' }).apply(project(), ctx(['a']))!;
    expect(l.project.tracks.main.elements.map((e) => [e.id, e.startTime, e.duration])).toEqual([['a', 0, S], ['ph', 4 * S, 4 * S]]);
    expect(l.selection).toEqual(['a']);
    const r = splitCommand({ at: S, keep: 'right' }).apply(project(), ctx(['a']))!;
    expect(r.project.tracks.main.elements.map((e) => [e.id, e.startTime, e.duration])).toEqual([['a-2', S, 3 * S], ['ph', 4 * S, 4 * S]]);
    expect(r.selection).toEqual(['a-2']);
    expect(splitCommand({ at: S, keep: 'left' }).label).toBe('Split and remove right');
    expect(splitCommand({ at: S, keep: 'right' }).label).toBe('Split and remove left');
    expect(splitCommand({ at: S, keep: 'both' }).label).toBe('Split');
  });
});

describe('splitCommand keeps keyframes (E7-T04a, A-E7-9)', () => {
  const k = (id: string, time: number, value: number) => ({ id, time, value, segmentToNext: 'linear' as const, tangentMode: 'auto' as const });
  it('divides channels at the cut: right keys shift to 0, a key lands on the cut', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[0]!, { animations: { opacity: { keys: [k('a', 0, 0), k('b', 4 * S, 1)] } } });
    const r = splitCommand({ at: S, keep: 'both' }).apply(p, ctx(['a']))!;
    const [l, rt] = r.project.tracks.main.elements as unknown as { animations: { opacity: { keys: { time: number; value: number }[] } } }[];
    expect(l!.animations.opacity.keys.map((x) => [x.time, x.value])).toEqual([[0, 0], [S, 0.25]]);
    expect(rt!.animations.opacity.keys.map((x) => [x.time, x.value])).toEqual([[0, 0.25], [3 * S, 1]]);
    expect(() => EditorProjectSchema.parse(r.project)).not.toThrow();
  });
  it('keeping one side keeps only its keys', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[0]!, { animations: { opacity: { keys: [k('a', 0, 0), k('b', 4 * S, 1)] } } });
    const r = splitCommand({ at: S, keep: 'right' }).apply(p, ctx(['a']))!;
    const [rt] = r.project.tracks.main.elements as unknown as { animations: { opacity: { keys: { time: number }[] } } }[];
    expect(rt!.animations.opacity.keys.map((x) => x.time)).toEqual([0, 3 * S]);
  });
  it('a clip without animations gets none', () => {
    const r = splitCommand({ at: S, keep: 'both' }).apply(project(), ctx(['a']))!;
    expect('animations' in r.project.tracks.main.elements[0]!).toBe(false);
  });
});
