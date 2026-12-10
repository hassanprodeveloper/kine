// Group edge snapping (E3-T02a, A-E3-7).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/group-move/snap.ts (sources are playhead, element edges and markers; keyframes dropped until E7).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';
import { buildSnapPoints } from '../snapping/build';
import { resolveSnap } from '../snapping/resolve';
import { elementEdgeSnapPoints, markerSnapPoints, playheadSnapPoints } from '../snapping/sources';
import { snapThresholdTicks } from '../snapping/threshold';
import type { SnapPoint } from '../snapping/types';
import type { MoveGroup } from './types';

/** Snaps whichever member edge (start or end) is closest to a snap point; returns the anchor start that makes it land. */
export function snapGroupEdges({ group, anchorStartTime, project, playheadTime, zoom }: { group: MoveGroup; anchorStartTime: number; project: EditorProject; playheadTime: number; zoom: number }): { snappedAnchorStartTime: number; snapPoint: SnapPoint | null } {
  const exclude = new Set(group.members.map((m) => m.elementId));
  const points = buildSnapPoints([() => elementEdgeSnapPoints(project, exclude), () => playheadSnapPoints(playheadTime), () => markerSnapPoints(project)]);
  const maxDistance = snapThresholdTicks(zoom);
  let best = Infinity;
  let snapped = anchorStartTime;
  let snapPoint: SnapPoint | null = null;
  for (const m of group.members) {
    const start = anchorStartTime + m.timeOffset;
    const s = resolveSnap({ targetTime: start, points, maxDistance });
    if (s.snapPoint && s.snapDistance < best) {
      best = s.snapDistance;
      snapped = s.snappedTime - m.timeOffset;
      snapPoint = s.snapPoint;
    }
    const e = resolveSnap({ targetTime: start + m.duration, points, maxDistance });
    if (e.snapPoint && e.snapDistance < best) {
      best = e.snapDistance;
      snapped = e.snappedTime - m.duration - m.timeOffset;
      snapPoint = e.snapPoint;
    }
  }
  return { snappedAnchorStartTime: snapped, snapPoint };
}
