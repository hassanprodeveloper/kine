// Nearest snap point (E3-T02a, A-E3-7).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/snapping/resolve.ts (object params renamed (points, maxDistance); same strict-less-than rule so a tie goes to the first point).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { SnapPoint, SnapResult } from './types';

export function resolveSnap({ targetTime, points, maxDistance }: { targetTime: number; points: readonly SnapPoint[]; maxDistance: number }): SnapResult {
  let closest: SnapPoint | null = null;
  let closestDistance = Infinity;
  for (const p of points) {
    const d = Math.abs(targetTime - p.time);
    if (d <= maxDistance && d < closestDistance) {
      closestDistance = d;
      closest = p;
    }
  }
  return { snappedTime: closest ? closest.time : targetTime, snapPoint: closest, snapDistance: closestDistance };
}
