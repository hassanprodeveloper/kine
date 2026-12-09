// Playhead visibility (E1-T03). Pure: returns the scrollLeft that shows the playhead.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/controllers/playhead-controller.ts (handlePlaybackUpdate: out-of-view playhead scrolls to the viewport centre).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { timeToX } from './geometry';

/** `scrollLeft` unchanged when the playhead is inside the viewport, else centred and clamped. */
export function scrollToShowPlayhead(i: { playhead: number; zoom: number; scrollLeft: number; viewportWidth: number; contentWidth: number }): number {
  const x = timeToX(i.playhead, i.zoom);
  if (x >= i.scrollLeft && x <= i.scrollLeft + i.viewportWidth) return i.scrollLeft;
  const max = Math.max(0, i.contentWidth - i.viewportWidth);
  return Math.max(0, Math.min(max, x - i.viewportWidth / 2));
}
