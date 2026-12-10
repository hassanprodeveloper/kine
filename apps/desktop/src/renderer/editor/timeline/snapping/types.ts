// Snapping types (E3-T02a, A-E3-7).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/snapping/types.ts (bookmark renamed marker, keyframe dropped until E7, ticks are plain numbers).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
export type SnapPointType = 'element-start' | 'element-end' | 'playhead' | 'marker';

export interface SnapPoint {
  /** Ticks. */
  time: number;
  type: SnapPointType;
  elementId?: string;
  trackId?: string;
}

export interface SnapResult {
  snappedTime: number;
  snapPoint: SnapPoint | null;
  snapDistance: number;
}

export type SnapPointSource = () => Iterable<SnapPoint>;
