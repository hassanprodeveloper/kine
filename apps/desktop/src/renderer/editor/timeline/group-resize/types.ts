// Group resize types (E3-T03a, A-E3-11).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/group-resize/types.ts (Kine element kinds; retime fields dropped until E5).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement } from '@kine/schema';

export type ResizeSide = 'left' | 'right';

export interface ResizeMember {
  id: string;
  type: EditorElement['type'];
  startTime: number;
  duration: number;
  trimStart: number;
  trimEnd: number;
  /** Source ticks per timeline tick (E5-T04a); absent is 1. */
  rate?: number;
  /** End of the nearest element before this one on its track, or `null` when there is none. */
  leftNeighborBound: number | null;
  /** Start of the nearest element after this one on its track, or `null` when there is none. */
  rightNeighborBound: number | null;
}

export interface ResizeUpdate {
  id: string;
  startTime: number;
  duration: number;
  trimStart: number;
  trimEnd: number;
}

export interface GroupResizeResult {
  /** The shared, clamped and frame-aligned delta that was applied (the dragged edge moves by this many ticks). */
  deltaTime: number;
  updates: ResizeUpdate[];
}
