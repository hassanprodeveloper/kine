// Tests for the ported group move modules (E3-T02a, A-E3-7, A-E3-8). Upstream: apps/web/src/timeline/group-move/*.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { buildMoveGroup } from './build-group';
import { resolveGroupMove } from './resolve-move';
import { snapGroupEdges } from './snap';

const el = (id: string, startTime: number, duration: number, type: 'image' | 'audio' | 'placeholder' = 'image'): EditorElement => {
  const base = { id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const };
  if (type === 'audio') return { ...base, type, assetId: 'x', muted: false };
  if (type === 'placeholder') return { ...base, type, shotId: 's', sceneId: 'sc' };
  return { ...base, type, assetId: 'x' };
};
function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [el('a', 0, S), el('b', 2 * S, S), el('ph', 4 * S, S, 'placeholder')];
  p.tracks.overlay = [{ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden: false, elements: [el('o', S, S)] }];
  return p;
}
const group = (p: EditorProject, ids: string[], anchorId: string) => buildMoveGroup({ project: p, ids, anchorId })!;

describe('group move (A-E3-7, A-E3-8)', () => {
  it('builds members with offsets from the anchor and display order', () => {
    const g = group(project(), ['a', 'b'], 'b');
    expect(g.members.map((m) => [m.elementId, m.timeOffset, m.trackSection, m.displayIndex])).toEqual([['b', 0, 'main', 1], ['a', -2 * S, 'main', 1]]);
    expect(buildMoveGroup({ project: project(), ids: ['a'], anchorId: 'nope' })).toBeNull();
  });
  it('moves a two-clip group from main to a new overlay track above the top', () => {
    const p = project();
    const r = resolveGroupMove({ project: p, group: group(p, ['a', 'b'], 'a'), anchorTargetTrackIndex: -1, anchorStartTime: 10 * S, fps: 24 })!;
    expect(r.createTracks).toEqual([{ id: 'overlay-2', kind: 'overlay', index: 0 }]);
    expect(r.moves.map((m) => [m.elementId, m.targetTrackId, m.newStartTime])).toEqual([['a', 'overlay-2', 10 * S], ['b', 'overlay-2', 12 * S]]);
    expect(r.targetSelection).toEqual(['a', 'b']);
  });
  it('refuses the whole move when one member cannot be placed', () => {
    const p = project();
    // the group starts after the placeholder's start and overlaps its span (4s..5s)
    expect(resolveGroupMove({ project: p, group: group(p, ['a', 'b'], 'a'), anchorTargetTrackIndex: 1, anchorStartTime: 4.5 * S, fps: 24 })).toBeNull();
    // a single clip dropped onto the placeholder
    expect(resolveGroupMove({ project: p, group: group(p, ['a'], 'a'), anchorTargetTrackIndex: 1, anchorStartTime: 4.5 * S, fps: 24 })).toBeNull();
    // incompatible: image onto an audio track index past the end is a new audio track -> refused
    expect(resolveGroupMove({ project: p, group: group(p, ['a'], 'a'), anchorTargetTrackIndex: 5, anchorStartTime: 0, fps: 24 })).toBeNull();
  });
  it('keeps overlay and main members on separate tracks and frame-snaps', () => {
    const p = project();
    const r = resolveGroupMove({ project: p, group: group(p, ['o', 'b'], 'b'), anchorTargetTrackIndex: 1, anchorStartTime: 6 * S + 1000, fps: 24 })!;
    expect(r.moves.map((m) => m.targetTrackId)).toEqual(['main', 'overlay-1']);
    expect(r.moves[0]!.newStartTime % 5000).toBe(0);
  });
  it('the earliest main clip is pulled to 0', () => {
    const p = project();
    p.tracks.main.elements = [el('b', 2 * S, S)];
    const r = resolveGroupMove({ project: p, group: group(p, ['o'], 'o'), anchorTargetTrackIndex: 1, anchorStartTime: S, fps: 24 })!;
    expect(r.moves[0]).toMatchObject({ targetTrackId: 'main', newStartTime: 0 });
  });
  it('edges snap to the playhead and to a marker', () => {
    const p = project();
    p.markers = [{ id: 'm', time: 20 * S, label: '', sceneId: null }];
    const g = group(p, ['o'], 'o'); // 1s long
    // start near playhead 8s
    expect(snapGroupEdges({ group: g, anchorStartTime: 8 * S + 3000, project: p, playheadTime: 8 * S, zoom: 1 }).snappedAnchorStartTime).toBe(8 * S);
    // END near marker 20s: start = 19s
    const r = snapGroupEdges({ group: g, anchorStartTime: 19 * S + 2000, project: p, playheadTime: 0, zoom: 1 });
    expect(r.snappedAnchorStartTime).toBe(19 * S);
    expect(r.snapPoint?.type).toBe('marker');
    // far away: unchanged
    expect(snapGroupEdges({ group: g, anchorStartTime: 12 * S, project: p, playheadTime: 0, zoom: 1 }).snapPoint).toBeNull();
  });
});
