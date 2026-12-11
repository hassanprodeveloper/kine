// Placement types (E3-T02a, A-E3-8).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/placement/types.ts (Kine track kinds; text/graphic/effect track types dropped).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement } from '@kine/schema';

export type TrackKind = 'main' | 'overlay' | 'audio';
export type ElementKind = EditorElement['type'];

export interface PlacementTimeSpan {
  startTime: number;
  duration: number;
  excludeElementId?: string;
}

export type PlacementStrategy =
  | { type: 'explicit'; trackId: string }
  | { type: 'firstAvailable' }
  | { type: 'preferIndex'; trackIndex: number; hoverDirection: 'above' | 'below'; verticalDragDirection?: 'up' | 'down' | null; createNewTrackOnly?: boolean }
  | { type: 'aboveSource'; sourceTrackIndex: number }
  | { type: 'alwaysNew'; position: 'highest' | 'default' };

export type PlacementResult =
  | { kind: 'existingTrack'; trackId: string; trackIndex: number; trackKind: TrackKind; adjustedStartTime?: number }
  | { kind: 'newTrack'; insertIndex: number; insertPosition: 'above' | 'below' | null; trackKind: TrackKind };
