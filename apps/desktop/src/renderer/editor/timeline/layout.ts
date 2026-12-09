// Timeline layout constants (E1-T03). Pixel values mirror the CSS tokens in TimelinePanel.module.css (4 px scale).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/components/layout.ts and track-layout.ts (video track, gap, labels column and ruler constants kept; text, audio, graphic and effect heights dropped until E3 and E5).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.

/** --space-16 (upstream 65). */
export const TRACK_HEIGHT_PX = 64;
/** --space-1 (upstream 6). */
export const TRACK_GAP_PX = 4;
/** 28 x --space-1 (upstream 112). */
export const LABELS_COLUMN_WIDTH_PX = 112;
/** --space-6 (upstream 22). */
export const RULER_HEIGHT_PX = 24;
/** Breathing room at the right of a fitted film. */
export const FIT_GUTTER_PX = 16;

export function totalTracksHeight(trackCount: number): number {
  return trackCount * TRACK_HEIGHT_PX + Math.max(0, trackCount - 1) * TRACK_GAP_PX;
}

/** Room a `HH:MM:SS:FF` ruler label needs (a label that would cross the end of the film is not drawn). */
export const TICK_LABEL_WIDTH_PX = 88;
