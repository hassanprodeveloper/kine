// Group move types (E3-T02a).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/group-move/types.ts (ElementRef replaced by ids; track types replaced by Kine kinds; selection is a list of ids).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { ElementKind, TrackKind } from '../placement/types';

export type GroupTrackSection = TrackKind;

export interface GroupMember {
  trackId: string;
  elementId: string;
  elementType: ElementKind;
  /** Ticks. */
  duration: number;
  /** Start relative to the anchor's start; negative for members before it. */
  timeOffset: number;
  trackSection: GroupTrackSection;
  sectionIndex: number;
  displayIndex: number;
}

export interface MoveGroup {
  anchor: GroupMember;
  members: GroupMember[];
}

export interface PlannedTrackCreation {
  id: string;
  kind: 'overlay' | 'audio';
  /** Display index to insert at (overlay, main, audio order). */
  index: number;
}

export interface PlannedElementMove {
  sourceTrackId: string;
  targetTrackId: string;
  elementId: string;
  newStartTime: number;
}

export interface GroupMoveResult {
  moves: PlannedElementMove[];
  createTracks: PlannedTrackCreation[];
  targetSelection: string[];
}
