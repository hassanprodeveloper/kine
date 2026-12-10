// Overlap check (E3-T02a).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/placement/overlap.ts (same logic over Kine elements).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { PlacementTimeSpan } from './types';

interface Spanned {
  id: string;
  startTime: number;
  duration: number;
}

export function canPlaceTimeSpansOnTrack(track: { elements: readonly Spanned[] }, timeSpans: readonly PlacementTimeSpan[]): boolean {
  return timeSpans.every(({ startTime, duration, excludeElementId }) => {
    const end = startTime + duration;
    return !track.elements.some((el) => el.id !== excludeElementId && startTime < el.startTime + el.duration && end > el.startTime);
  });
}
