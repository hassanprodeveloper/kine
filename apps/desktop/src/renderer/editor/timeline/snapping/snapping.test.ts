// Tests for the ported snapping modules (E3-T02a, A-E3-7). Upstream: apps/web/src/timeline/snapping/*.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { emptyEditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { buildSnapPoints } from './build';
import { resolveSnap } from './resolve';
import { elementEdgeSnapPoints, markerSnapPoints, playheadSnapPoints } from './sources';
import { snapThresholdTicks } from './threshold';
import type { SnapPoint } from './types';

const pt = (time: number, type: SnapPoint['type'] = 'playhead'): SnapPoint => ({ time, type });

describe('snapping (A-E3-7)', () => {
  it('the nearest point wins', () => {
    const r = resolveSnap({ targetTime: 1000, points: [pt(900), pt(1030), pt(1500)], maxDistance: 200 });
    expect(r.snappedTime).toBe(1030);
    expect(r.snapDistance).toBe(30);
  });
  it('a tie goes to the first source', () => {
    const a = pt(900, 'element-end');
    const r = resolveSnap({ targetTime: 1000, points: [a, pt(1100, 'marker')], maxDistance: 200 });
    expect(r.snapPoint).toBe(a);
  });
  it('outside the threshold the target is unchanged', () => {
    const r = resolveSnap({ targetTime: 1000, points: [pt(1300)], maxDistance: 200 });
    expect(r).toEqual({ snappedTime: 1000, snapPoint: null, snapDistance: Infinity });
  });
  it('threshold at zoom 1 is 10/50 s = 24000 ticks and shrinks with zoom', () => {
    expect(snapThresholdTicks(1)).toBe(24000);
    expect(snapThresholdTicks(2)).toBe(12000);
    expect(snapThresholdTicks(1, 20)).toBe(48000);
  });
  it('sources: playhead, element edges except excluded ids, every marker', () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [
      { id: 'a', name: 'a', startTime: 0, duration: 100, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', type: 'image', assetId: 'x' },
      { id: 'b', name: 'b', startTime: 100, duration: 50, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', type: 'image', assetId: 'y' },
    ];
    p.markers = [{ id: 'm', time: 77, label: '', sceneId: null }];
    const pts = buildSnapPoints([() => elementEdgeSnapPoints(p, new Set(['a'])), () => playheadSnapPoints(5), () => markerSnapPoints(p)]);
    expect(pts.map((x) => [x.type, x.time])).toEqual([['element-start', 100], ['element-end', 150], ['playhead', 5], ['marker', 77]]);
  });
});
