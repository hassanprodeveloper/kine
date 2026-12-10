// Snap threshold (E3-T02a, A-E3-7).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/snapping/threshold.ts (uses geometry.ts BASE_PX_PER_SECOND).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND } from '@kine/schema';
import { BASE_PX_PER_SECOND } from '../geometry';

export const SNAP_THRESHOLD_PX = 10;

/** Upstream getTimelineSnapThresholdInTicks: the pixel threshold at this zoom, in ticks. */
export function snapThresholdTicks(zoom: number, px: number = SNAP_THRESHOLD_PX): number {
  return (px / (BASE_PX_PER_SECOND * zoom)) * TICKS_PER_SECOND;
}
