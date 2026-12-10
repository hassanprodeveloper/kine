// Group move resolution (E3-T02a, A-E3-8).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/group-move/resolve-move.ts (members that share a source track share one target track (upstream gave each member its own); target index below 0 or past the last track plans new tracks (overlay at the top, audio at the bottom); Kine kinds; times frame-snapped).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, type EditorFps, type EditorProject } from '@kine/schema';
import { canElementGoOnTrack } from '../placement/compatibility';
import { canPlaceTimeSpansOnTrack } from '../placement/overlap';
import { displayTracks } from '../placement/resolve';
import { buildEmptyTrack } from '../placement/track-factory';
import { getTrackPlacementByDisplayIndex } from './track-placement';
import type { GroupMember, GroupMoveResult, MoveGroup, PlannedElementMove, PlannedTrackCreation } from './types';

/** Members grouped by source track, in display order. */
function sourceTracks(group: MoveGroup): { trackId: string; displayIndex: number; members: GroupMember[] }[] {
  const by = new Map<string, { trackId: string; displayIndex: number; members: GroupMember[] }>();
  for (const m of group.members) {
    const e = by.get(m.trackId) ?? { trackId: m.trackId, displayIndex: m.displayIndex, members: [] };
    e.members.push(m);
    by.set(m.trackId, e);
  }
  return [...by.values()].sort((a, b) => a.displayIndex - b.displayIndex);
}

/** `anchorTargetTrackIndex` is a display index (overlay top first, main, audio). Below 0: new overlay tracks above the top. Past the last: new audio tracks. `null` refuses the whole move. */
export function resolveGroupMove({ project, group, anchorTargetTrackIndex, anchorStartTime, fps }: { project: EditorProject; group: MoveGroup; anchorTargetTrackIndex: number; anchorStartTime: number; fps: EditorFps }): GroupMoveResult | null {
  const sources = sourceTracks(group);
  const total = displayTracks(project).length;
  const requested = snapToFrame(anchorStartTime, fps);
  const targets = new Map<string, string>(); // source track id -> target track id
  const createTracks: PlannedTrackCreation[] = [];

  if (anchorTargetTrackIndex < 0 || anchorTargetTrackIndex >= total) {
    const audio = anchorTargetTrackIndex >= total;
    const allAudio = group.members.every((m) => m.elementType === 'audio');
    const noneAudio = group.members.every((m) => m.elementType !== 'audio');
    if (audio ? !allAudio : !noneAudio) return null;
    const kind = audio ? 'audio' : 'overlay';
    const start = audio ? total : 0;
    const reserved: string[] = [];
    sources.forEach((s, i) => {
      const { id } = buildEmptyTrack(kind, project, reserved);
      reserved.push(id);
      createTracks.push({ id, kind, index: start + i });
      targets.set(s.trackId, id);
    });
  } else {
    const anchorSource = sources.findIndex((s) => s.trackId === group.anchor.trackId);
    const anchorPlacement = getTrackPlacementByDisplayIndex(project, anchorTargetTrackIndex);
    if (anchorSource < 0 || !anchorPlacement) return null;
    const accepts = (displayIndex: number, s: (typeof sources)[number]) => {
      const p = getTrackPlacementByDisplayIndex(project, displayIndex);
      return p !== null && s.members.every((m) => canElementGoOnTrack(m.elementType, p.kind)) ? p : null;
    };
    const used = new Set<string>();
    const anchorTarget = accepts(anchorTargetTrackIndex, sources[anchorSource]!);
    if (!anchorTarget) return null;
    targets.set(sources[anchorSource]!.trackId, anchorTarget.trackId);
    used.add(anchorTarget.trackId);
    for (const step of [-1, 1] as const) {
      let boundary = anchorTargetTrackIndex;
      for (let j = anchorSource + step; j >= 0 && j < sources.length; j += step) {
        let found: ReturnType<typeof accepts> = null;
        for (let d = boundary + step; d >= 0 && d < total && !found; d += step) {
          const p = accepts(d, sources[j]!);
          if (p && !used.has(p.trackId)) found = p;
        }
        if (!found) return null;
        targets.set(sources[j]!.trackId, found.trackId);
        used.add(found.trackId);
        boundary = found.displayIndex;
      }
    }
  }

  const anchorStart = clampAnchorStart({ project, group, requested, targets });
  const moves: PlannedElementMove[] = group.members.map((m) => ({
    sourceTrackId: m.trackId,
    targetTrackId: targets.get(m.trackId)!,
    elementId: m.elementId,
    newStartTime: anchorStart + m.timeOffset,
  }));
  if (createTracks.length === 0 && !canApplyMoves(project, group, moves)) return null;
  return { moves, createTracks, targetSelection: moves.map((m) => m.elementId) };
}

function clampAnchorStart({ project, group, requested, targets }: { project: EditorProject; group: MoveGroup; requested: number; targets: ReadonlyMap<string, string> }): number {
  const min = group.members.reduce((acc, m) => (m.timeOffset < 0 ? Math.max(acc, -m.timeOffset) : acc), 0);
  let start = Math.max(requested, min);
  const mainId = project.tracks.main.id;
  const onMain = group.members.find((m) => targets.get(m.trackId) === mainId);
  if (!onMain) return start;
  const moving = new Set(group.members.map((m) => m.elementId));
  let earliest: number | null = null;
  for (const el of project.tracks.main.elements) if (!moving.has(el.id) && (earliest === null || el.startTime < earliest)) earliest = el.startTime;
  if (earliest === null || start + onMain.timeOffset <= earliest) start = Math.max(min, -onMain.timeOffset);
  return start;
}

function canApplyMoves(project: EditorProject, group: MoveGroup, moves: readonly PlannedElementMove[]): boolean {
  const moving = new Set(moves.map((m) => m.elementId));
  const durations = new Map(group.members.map((m) => [m.elementId, m.duration]));
  const byTarget = new Map<string, PlannedElementMove[]>();
  for (const m of moves) byTarget.set(m.targetTrackId, [...(byTarget.get(m.targetTrackId) ?? []), m]);
  const tracks = displayTracks(project);
  for (const [trackId, list] of byTarget) {
    const d = tracks.find((t) => t.track.id === trackId);
    if (!d) return false;
    const spans = list.map((m) => ({ startTime: m.newStartTime, duration: durations.get(m.elementId) ?? 0 })).sort((a, b) => a.startTime - b.startTime);
    for (let i = 1; i < spans.length; i++) if (spans[i - 1]!.startTime + spans[i - 1]!.duration > spans[i]!.startTime) return false;
    if (!canPlaceTimeSpansOnTrack({ elements: d.track.elements.filter((e) => !moving.has(e.id)) }, spans)) return false;
  }
  return true;
}
