// Snap sources (E3-T02a, A-E3-7).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/{playhead-snap-source,element-snap-source}.ts, bookmarks/snap-source.ts (merged into one file; bookmarks are Kine markers; tracks come from the editor project).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';
import type { SnapPoint } from './types';

export function playheadSnapPoints(playheadTime: number): SnapPoint[] {
  return [{ time: playheadTime, type: 'playhead' }];
}

/** Display order: overlay, main, audio. Every element start and end except the excluded ids; placeholders are targets too (A-E3-3). */
export function elementEdgeSnapPoints(project: EditorProject, excludeIds?: ReadonlySet<string>): SnapPoint[] {
  const points: SnapPoint[] = [];
  for (const track of [...project.tracks.overlay, project.tracks.main, ...project.tracks.audio]) {
    for (const el of track.elements) {
      if (excludeIds?.has(el.id)) continue;
      points.push(
        { time: el.startTime, type: 'element-start', elementId: el.id, trackId: track.id },
        { time: el.startTime + el.duration, type: 'element-end', elementId: el.id, trackId: track.id },
      );
    }
  }
  return points;
}

export function markerSnapPoints(project: EditorProject): SnapPoint[] {
  return project.markers.map((m) => ({ time: m.time, type: 'marker' as const }));
}
