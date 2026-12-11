// Tests for the marker commands (E3-T04, A-E3-14). Upstream: commands/scene/{toggle,remove}-bookmark.ts, timeline/bookmarks/utils.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../../commands/types';
import { removeMarkerCommand, toggleMarkerCommand } from './markers';

const F = 5000;
const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const withScene = (): EditorProject => {
  const p = emptyEditorProject();
  p.markers = [{ id: 'scene-1', time: 0, label: 'Scene 1', sceneId: 's1' }];
  return p;
};

describe('toggleMarkerCommand', () => {
  it('adds a user marker at the frame-snapped time', () => {
    const r = toggleMarkerCommand(24 * F + 1200).apply(withScene(), ctx)!;
    expect(r.project.markers.at(-1)).toEqual({ id: 'marker-1', time: 24 * F, label: 'Marker 1', sceneId: null });
    expect(r.targets).toEqual([]);
  });
  it('toggling twice is identity', () => {
    const p = withScene();
    const a = toggleMarkerCommand(24 * F).apply(p, ctx)!.project;
    expect(toggleMarkerCommand(24 * F + 100).apply(a, ctx)!.project).toEqual(p);
  });
  it('fills the smallest unused n', () => {
    let p = withScene();
    for (const t of [F, 2 * F, 3 * F]) p = toggleMarkerCommand(t).apply(p, ctx)!.project;
    p.markers = p.markers.filter((m) => m.id !== 'marker-2');
    expect(toggleMarkerCommand(9 * F).apply(p, ctx)!.project.markers.at(-1)).toMatchObject({ id: 'marker-2', label: 'Marker 2' });
  });
  it('leaves scene markers untouched, even at the same time', () => {
    const r = toggleMarkerCommand(0).apply(withScene(), ctx)!;
    expect(r.project.markers.map((m) => m.id)).toEqual(['scene-1', 'marker-1']);
  });
});

describe('removeMarkerCommand', () => {
  it('removes a user marker and refuses scene markers', () => {
    const p = toggleMarkerCommand(F).apply(withScene(), ctx)!.project;
    expect(removeMarkerCommand('marker-1').apply(p, ctx)!.project.markers.map((m) => m.id)).toEqual(['scene-1']);
    expect(removeMarkerCommand('scene-1').apply(p, ctx)).toBeNull();
    expect(removeMarkerCommand('zz').apply(p, ctx)).toBeNull();
  });
});
