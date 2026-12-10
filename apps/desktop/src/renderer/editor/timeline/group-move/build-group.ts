// Group building (E3-T02a).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/group-move/build-group.ts (ids instead of ElementRef (element ids are unique in a project)).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';
import { displayTracks } from '../placement/resolve';
import { getTrackPlacementById } from './track-placement';
import type { GroupMember, MoveGroup } from './types';

export function buildMoveGroup({ project, ids, anchorId }: { project: EditorProject; ids: readonly string[]; anchorId: string }): MoveGroup | null {
  const found = new Map<string, { trackId: string; el: EditorProject['tracks']['main']['elements'][number] }>();
  for (const { track } of displayTracks(project)) for (const el of track.elements) found.set(el.id, { trackId: track.id, el });
  const anchor = found.get(anchorId);
  if (!anchor) return null;
  const members: GroupMember[] = [];
  for (const id of new Set([anchorId, ...ids])) {
    const f = found.get(id);
    const placement = f ? getTrackPlacementById(project, f.trackId) : null;
    if (!f || !placement) continue;
    members.push({
      trackId: f.trackId,
      elementId: id,
      elementType: f.el.type,
      duration: f.el.duration,
      timeOffset: f.el.startTime - anchor.el.startTime,
      trackSection: placement.section,
      sectionIndex: placement.sectionIndex,
      displayIndex: placement.displayIndex,
    });
  }
  const anchorMember = members.find((m) => m.elementId === anchorId);
  return anchorMember ? { anchor: anchorMember, members } : null;
}
