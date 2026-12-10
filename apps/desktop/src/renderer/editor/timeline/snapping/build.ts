// Snap point collection (E3-T02a).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/snapping/build.ts (renamed, same logic).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { SnapPoint, SnapPointSource } from './types';

export function buildSnapPoints(sources: readonly SnapPointSource[]): SnapPoint[] {
  const points: SnapPoint[] = [];
  for (const source of sources) for (const p of source()) points.push(p);
  return points;
}
