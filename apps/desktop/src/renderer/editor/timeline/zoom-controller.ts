// Zoom scroll anchoring (E1-T03). Pure: no DOM, the panel applies the returned scrollLeft.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/controllers/zoom-controller.ts (applyZoomLayout: keep the playhead at the same viewport offset when zoomed in; the 0.15 slider threshold is kept).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { timeToX, zoomToSlider } from './geometry';

/** Upstream components/interaction.ts: above this slider position the playhead anchors the zoom. */
export const ZOOM_ANCHOR_PLAYHEAD_THRESHOLD = 0.15;

export interface ZoomAnchorInput {
  previousZoom: number;
  zoom: number;
  minZoom: number;
  scrollLeft: number;
  /** Ticks. */
  playhead: number;
  viewportWidth: number;
  /** Width of the content at the new zoom. */
  contentWidth: number;
}

/** The scrollLeft after a zoom change: the playhead keeps its viewport offset (clamped); under the threshold the film is anchored at the left. */
export function scrollAfterZoom(i: ZoomAnchorInput): number {
  const max = Math.max(0, i.contentWidth - i.viewportWidth);
  const clamp = (n: number): number => Math.max(0, Math.min(max, n));
  if (zoomToSlider(i.zoom, i.minZoom) >= ZOOM_ANCHOR_PLAYHEAD_THRESHOLD) {
    const offset = timeToX(i.playhead, i.previousZoom) - i.scrollLeft;
    return clamp(timeToX(i.playhead, i.zoom) - offset);
  }
  return clamp(i.scrollLeft);
}

/** Wheel zoom factor (upstream handleWheel): ctrl or meta plus a vertical wheel. */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const normalized = deltaMode === 1 ? deltaY * 16 : deltaY;
  const capped = Math.sign(normalized) * Math.min(Math.abs(normalized), 30);
  return Math.exp(-capped / 300);
}
