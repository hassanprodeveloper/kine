import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it, vi } from 'vitest';
import type { Command } from '../commands/types';
import { BASE_PX_PER_SECOND } from './geometry';
import { DRAG_THRESHOLD_PX, ElementInteraction, type DragPreview } from './element-interaction';

const TPS = 120_000;
const clip = (id: string, startTime: number, duration = TPS) => ({ type: 'video' as const, id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto' as const, assetId: `a-${id}`, source: null });
const no = { shift: false, meta: false, ctrl: false };

function setup(o: { snapping?: boolean; playhead?: number; trackIndex?: number; selected?: string[] } = {}) {
  const project: EditorProject = emptyEditorProject();
  project.tracks.main.elements = [clip('a', 0), clip('b', 2 * TPS), clip('c', 4 * TPS)];
  const previews: (DragPreview | null)[] = [];
  const executed: Command[] = [];
  const select = vi.fn();
  const host = {
    project: () => project,
    fps: () => 24 as const,
    zoom: () => 1,
    playhead: () => o.playhead ?? 10 * TPS,
    snapping: () => o.snapping ?? true,
    selectedIds: () => o.selected ?? [],
    trackIndexAt: () => o.trackIndex ?? 0,
    select,
    execute: (c: Command) => void executed.push(c),
    preview: (p: DragPreview | null) => void previews.push(p),
  };
  return { s: new ElementInteraction(host), project, previews, executed, select };
}
const px = (seconds: number) => seconds * BASE_PX_PER_SECOND;

describe('ElementInteraction (E3-T02b)', () => {
  it('a press without a drag selects; modifiers toggle', () => {
    const t = setup();
    t.s.down(100, 10, 'b', no);
    t.s.move(100 + DRAG_THRESHOLD_PX - 1, 10);
    t.s.up();
    expect(t.select).toHaveBeenCalledWith('b', 'replace');
    expect(t.previews).toEqual([]);
    expect(t.executed).toEqual([]);
    t.s.down(0, 0, 'c', { ...no, shift: true });
    t.s.up();
    expect(t.select).toHaveBeenLastCalledWith('c', 'toggle');
  });

  it('crossing 4 px starts the drag, selects the pressed clip and previews an offset', () => {
    const t = setup({ snapping: false });
    t.s.down(100, 10, 'b', no);
    t.s.move(100 + DRAG_THRESHOLD_PX, 10);
    expect(t.s.dragging).toBe(true);
    expect(t.select).toHaveBeenCalledWith('b', 'replace');
    expect(t.previews.at(-1)!.ids).toEqual(['b']);
  });

  it('snaps to a neighbour edge within 10 px, not beyond, and not when off', () => {
    // b starts at 2 s; a ends at 1 s. Dragging b left by 1 s - 6 px lands within 10 px of a's end.
    const near = setup();
    near.s.down(500, 0, 'b', no);
    near.s.move(500 - px(1) + 6, 0);
    expect(near.previews.at(-1)!.snapTime).toBe(TPS);
    near.s.up();
    expect(near.executed).toHaveLength(1);
    const far = setup();
    far.s.down(500, 0, 'b', no);
    far.s.move(500 - px(1) + 30, 0);
    expect(far.previews.at(-1)!.snapTime).toBeNull();
    const off = setup({ snapping: false });
    off.s.down(500, 0, 'b', no);
    off.s.move(500 - px(1) + 6, 0);
    expect(off.previews.at(-1)!.snapTime).toBeNull();
  });

  it('Escape cancels with no command', () => {
    const t = setup();
    t.s.down(0, 0, 'b', no);
    t.s.move(40, 0);
    t.s.cancel();
    t.s.up();
    expect(t.executed).toEqual([]);
    expect(t.previews.at(-1)).toBeNull();
    expect(t.s.active).toBe(false);
  });

  it('a target above the top track plans a new overlay track', () => {
    const t = setup({ trackIndex: -1, snapping: false });
    t.s.down(0, 50, 'b', no);
    t.s.move(0, -20);
    t.s.up();
    const r = t.executed[0]!.apply(t.project, { fps: 24, currentTime: 0, selectedIds: [] })!;
    expect(r.project.tracks.overlay).toHaveLength(1);
    expect(r.project.tracks.overlay[0]!.elements.map((e) => e.id)).toEqual(['b']);
  });

  it('a multi-selection drags together', () => {
    const t = setup({ selected: ['b', 'c'], snapping: false });
    t.s.down(0, 0, 'b', no);
    t.s.move(px(0.5), 0);
    expect(t.previews.at(-1)!.ids).toEqual(['b', 'c']);
    expect(t.select).not.toHaveBeenCalled();
  });

  it('a placeholder is never moved', () => {
    const t = setup();
    t.project.tracks.main.elements.push({ type: 'placeholder', id: 'ph', name: 'ph', startTime: 6 * TPS, duration: TPS, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: 's', sceneId: 'c' });
    t.s.down(0, 0, 'ph', no);
    t.s.move(60, 0);
    t.s.up();
    expect(t.executed).toEqual([]);
  });
});
