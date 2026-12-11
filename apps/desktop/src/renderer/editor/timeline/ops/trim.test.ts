// Tests for the trim command (E3-T03a, A-E3-11). Upstream: commands/timeline/element/update-elements.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { EditorProjectSchema, TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../../commands/types';
import { trimCommand } from './trim';

const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const base = (id: string, startTime: number, duration: number) => ({ id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const });
const img = (id: string, s: number, d: number): EditorElement => ({ ...base(id, s, d), type: 'image', assetId: 'x' }) as EditorElement;
const vid = (id: string, s: number, d: number, trimStart = 0, trimEnd = 0): EditorElement => ({ ...base(id, s, d), trimStart, trimEnd, type: 'video', assetId: 'x', muted: false, source: null }) as EditorElement;
function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [img('a', 0, 2 * S), img('b', 3 * S, 2 * S), vid('v', 6 * S, 2 * S, S, S), { ...base('ph', 9 * S, S), type: 'placeholder', shotId: 's', sceneId: 'sc' }];
  p.tracks.overlay = [{ id: 'o1', name: 'O', muted: false, hidden: false, elements: [img('c', 0, 3 * S)] }];
  return p;
}

describe('trimCommand', () => {
  it('trims and reports targets', () => {
    const r = trimCommand({ ids: ['b'], side: 'right', deltaTime: S }).apply(project(), ctx)!;
    expect(r.project.tracks.main.elements[1]).toMatchObject({ startTime: 3 * S, duration: 3 * S });
    expect(r.targets).toEqual(['b']);
    expect(() => EditorProjectSchema.parse(r.project)).not.toThrow();
    expect(trimCommand({ ids: ['b'], side: 'right', deltaTime: S }).label).toBe('Trim');
  });
  it('rate 2: trimming 1 s off the right end gives 2 s of trimEnd', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[2]!, { retime: { rate: 2 } });
    const r = trimCommand({ ids: ['v'], side: 'right', deltaTime: -S }).apply(p, ctx)!;
    expect(r.project.tracks.main.elements[2]).toMatchObject({ duration: S, trimEnd: 3 * S });
  });
  it('a video cannot extend beyond its source, an image can', () => {
    const v = trimCommand({ ids: ['v'], side: 'right', deltaTime: 5 * S }).apply(project(), ctx)!;
    expect(v.project.tracks.main.elements[2]).toMatchObject({ duration: 3 * S, trimEnd: 0 });
    const i = trimCommand({ ids: ['c'], side: 'right', deltaTime: 5 * S }).apply(project(), ctx)!;
    expect(i.project.tracks.overlay[0]!.elements[0]!.duration).toBe(8 * S);
  });
  it('stops at the neighbour', () => {
    const r = trimCommand({ ids: ['a'], side: 'right', deltaTime: 5 * S }).apply(project(), ctx)!;
    expect(r.project.tracks.main.elements[0]!.duration).toBe(3 * S);
    const l = trimCommand({ ids: ['b'], side: 'left', deltaTime: -5 * S }).apply(project(), ctx)!;
    expect(l.project.tracks.main.elements[1]).toMatchObject({ startTime: 2 * S, duration: 3 * S });
  });
  it('keeps one frame', () => {
    const r = trimCommand({ ids: ['a'], side: 'right', deltaTime: -9 * S }).apply(project(), ctx)!;
    expect(r.project.tracks.main.elements[0]!.duration).toBe(5000);
  });
  it('a group of two moves by one shared clamped delta; placeholders and no-ops give null', () => {
    const r = trimCommand({ ids: ['a', 'v'], side: 'right', deltaTime: 4 * S }).apply(project(), ctx)!;
    expect(r.project.tracks.main.elements.map((e) => e.duration)).toEqual([3 * S, 2 * S, 3 * S, S]);
    expect(trimCommand({ ids: ['ph'], side: 'right', deltaTime: S }).apply(project(), ctx)).toBeNull();
    expect(trimCommand({ ids: ['v'], side: 'right', deltaTime: 0 }).apply(project(), ctx)).toBeNull();
    expect(trimCommand({ ids: ['zz'], side: 'right', deltaTime: S }).apply(project(), ctx)).toBeNull();
  });
});

describe('trimCommand keeps keyframes (E7-T04a, A-E7-9)', () => {
  const k = (id: string, time: number, value: number) => ({ id, time, value, segmentToNext: 'linear' as const, tangentMode: 'auto' as const });
  const keysOf = (p: EditorProject, id: string) => (p.tracks.main.elements.find((e) => e.id === id) as unknown as { animations?: { opacity: { keys: { time: number; value: number }[] } } }).animations?.opacity.keys.map((x) => [x.time, x.value]);
  it('a left trim shifts keys earlier so they stay on their source frames', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[1]!, { animations: { opacity: { keys: [k('a', 0, 0), k('b', 2 * S, 1)] } } });
    const r = trimCommand({ ids: ['b'], side: 'left', deltaTime: S / 2 }).apply(p, ctx)!;
    expect(keysOf(r.project, 'b')).toEqual([[0, 0.25], [1.5 * S, 1]]);
    expect(() => EditorProjectSchema.parse(r.project)).not.toThrow();
  });
  it('extending the left edge shifts keys later', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[1]!, { animations: { opacity: { keys: [k('a', 0, 0), k('b', 2 * S, 1)] } } });
    const r = trimCommand({ ids: ['b'], side: 'left', deltaTime: -S / 2 }).apply(p, ctx)!;
    expect(keysOf(r.project, 'b')).toEqual([[S / 2, 0], [2.5 * S, 1]]);
  });
  it('a right trim clamps keys to the new duration', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[1]!, { animations: { opacity: { keys: [k('a', 0, 0), k('b', 2 * S, 1)] } } });
    const r = trimCommand({ ids: ['b'], side: 'right', deltaTime: -S }).apply(p, ctx)!;
    expect(keysOf(r.project, 'b')).toEqual([[0, 0], [S, 0.5]]);
  });
  it('a right extension keeps the keys', () => {
    const p = project();
    Object.assign(p.tracks.main.elements[1]!, { animations: { opacity: { keys: [k('a', 0, 0), k('b', 2 * S, 1)] } } });
    const r = trimCommand({ ids: ['b'], side: 'right', deltaTime: S / 2 }).apply(p, ctx)!;
    expect(keysOf(r.project, 'b')).toEqual([[0, 0], [2 * S, 1]]);
  });
});
