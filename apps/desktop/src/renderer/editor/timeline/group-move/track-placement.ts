// Track placement lookups (E3-T02a).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/group-move/track-placement.ts (over the Kine project).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';
import { displayTracks } from '../placement/resolve';
import type { TrackKind } from '../placement/types';

export interface TrackPlacement {
  trackId: string;
  kind: TrackKind;
  section: TrackKind;
  sectionIndex: number;
  displayIndex: number;
}

export function getTrackPlacementByDisplayIndex(project: EditorProject, displayIndex: number): TrackPlacement | null {
  const d = displayTracks(project)[displayIndex];
  if (!d) return null;
  const sectionIndex = d.kind === 'main' ? -1 : d.kind === 'overlay' ? displayIndex : displayIndex - project.tracks.overlay.length - 1;
  return { trackId: d.track.id, kind: d.kind, section: d.kind, sectionIndex, displayIndex };
}

export function getTrackPlacementById(project: EditorProject, trackId: string): TrackPlacement | null {
  const i = displayTracks(project).findIndex((d) => d.track.id === trackId);
  return i < 0 ? null : getTrackPlacementByDisplayIndex(project, i);
}
