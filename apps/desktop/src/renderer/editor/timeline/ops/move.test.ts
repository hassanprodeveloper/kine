// Tests for the move and nudge commands (E3-T02a, A-E3-3). Upstream: commands/timeline/element/move-elements.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { EditorProjectSchema, TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { createCommandManager } from '../../commands/manager';
import type { EditContext } from '../../commands/types';
import { moveCommand, nudgeCommand } from './move';

const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const el = (id: string, startTime: number, duration: number, type: 'image' | 'placeholder' = 'image'): EditorElement => {
  const base = { id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const };
  return type === 'placeholder' ? { ...base, type, shotId: 's', sceneId: 'sc' } : { ...base, type, assetId: 'x' };
};
function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [el('a', 0, S), el('b', 2 * S, S), el('ph', 4 * S, S, 'placeholder')];
  return p;
}

describe('moveCommand', () => {
  it('moves through the manager: origin flips for targets only, new track created, result parses', () => {
    let cur = project();
    const m = createCommandManager(() => cur);
    const applied = m.execute(moveCommand({ ids: ['a', 'b'], anchorId: 'a', targetTrackIndex: -1, startTime: 10 * S }), ctx);
    expect(applied).not.toBe(false);
    cur = (applied as { project: EditorProject }).project;
    expect(() => EditorProjectSchema.parse(cur)).not.toThrow();
    expect(cur.tracks.overlay.map((t) => t.id)).toEqual(['overlay-1']);
    expect(cur.tracks.overlay[0]!.name).toBe('Overlay 1');
    expect(cur.tracks.overlay[0]!.elements.map((e) => [e.id, e.startTime, e.origin])).toEqual([['a', 10 * S, 'user'], ['b', 12 * S, 'user']]);
    expect(cur.tracks.main.elements.map((e) => [e.id, e.origin])).toEqual([['ph', 'auto']]);
    expect(applied && (applied as { selection?: readonly string[] }).selection).toEqual(['a', 'b']);
  });
  it('apply returns targets and selection = ids and sorts by start', () => {
    const r = moveCommand({ ids: ['a'], anchorId: 'a', targetTrackIndex: 0, startTime: 3 * S }).apply(project(), ctx)!;
    expect(r.targets).toEqual(['a']);
    expect(r.selection).toEqual(['a']);
    expect(r.project.tracks.main.elements.map((e) => e.id)).toEqual(['b', 'a', 'ph']);
  });
  it('skips locked placeholders and returns null when nothing moves or placement fails', () => {
    expect(moveCommand({ ids: ['ph'], anchorId: 'ph', targetTrackIndex: 0, startTime: 0 }).apply(project(), ctx)).toBeNull();
    expect(moveCommand({ ids: ['b'], anchorId: 'b', targetTrackIndex: 0, startTime: 2 * S }).apply(project(), ctx)).toBeNull();
    expect(moveCommand({ ids: ['a'], anchorId: 'a', targetTrackIndex: 0, startTime: 4 * S }).apply(project(), ctx)).toBeNull();
    const r = moveCommand({ ids: ['a', 'ph'], anchorId: 'a', targetTrackIndex: -1, startTime: S }).apply(project(), ctx)!;
    expect(r.targets).toEqual(['a']);
  });
});

describe('nudgeCommand', () => {
  it('shifts by frames x ticksPerFrame on the same track', () => {
    const r = nudgeCommand({ ids: ['a'], frames: 2 }).apply(project(), ctx)!;
    expect(r.project.tracks.main.elements[0]!.startTime).toBe(10000);
    expect(r.targets).toEqual(['a']);
    expect(() => EditorProjectSchema.parse(r.project)).not.toThrow();
  });
  it('is clamped at 0 and a no-op at 0 returns null', () => {
    const p = project();
    p.tracks.main.elements = [el('b', 10000, S)];
    expect(nudgeCommand({ ids: ['b'], frames: -10 }).apply(p, ctx)!.project.tracks.main.elements[0]!.startTime).toBe(0);
    expect(nudgeCommand({ ids: ['a'], frames: -1 }).apply(project(), ctx)).toBeNull();
  });
  it('returns null on overlap with a neighbour', () => {
    expect(nudgeCommand({ ids: ['a'], frames: 24 * 2 }).apply(project(), ctx)).toBeNull();
  });
});
