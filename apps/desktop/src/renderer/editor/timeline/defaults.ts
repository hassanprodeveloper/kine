// Timeline view defaults (E1-T03).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/defaults.ts (only DEFAULTS.timeline.viewState; the element defaults belong to E3 and E6).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
export interface TimelineViewState {
  zoomLevel: number;
  scrollLeft: number;
}

export const DEFAULT_TIMELINE_VIEW_STATE: TimelineViewState = { zoomLevel: 1, scrollLeft: 0 };
