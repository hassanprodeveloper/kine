// Track placement resolution (E3-T02a, A-E3-8).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/placement/{resolve,insert-index}.ts (insert-index folded in; Kine track kinds; no text/graphic/effect).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject, EditorTrack } from '@kine/schema';
import { canPlaceTimeSpansOnTrack } from './overlap';
import { enforceMainTrackStart } from './main-track';
import { canElementGoOnTrack } from './compatibility';
import type { ElementKind, PlacementResult, PlacementStrategy, PlacementTimeSpan, TrackKind } from './types';

export interface DisplayTrack {
  track: EditorTrack;
  kind: TrackKind;
}

/** Overlay (top first), main, audio. */
export function displayTracks(project: EditorProject): DisplayTrack[] {
  return [
    ...project.tracks.overlay.map((track) => ({ track, kind: 'overlay' as const })),
    { track: project.tracks.main, kind: 'main' as const },
    ...project.tracks.audio.map((track) => ({ track, kind: 'audio' as const })),
  ];
}

export function defaultInsertIndex(project: EditorProject, kind: 'overlay' | 'audio'): number {
  return kind === 'audio' ? project.tracks.overlay.length + 1 + project.tracks.audio.length : project.tracks.overlay.length;
}

export function highestInsertIndex(project: EditorProject, kind: 'overlay' | 'audio'): number {
  return kind === 'audio' ? project.tracks.overlay.length + 1 : 0;
}

function preferredNewTrack(project: EditorProject, kind: 'overlay' | 'audio', preferredIndex: number, direction: 'above' | 'below') {
  const count = project.tracks.overlay.length + 1 + project.tracks.audio.length;
  const safe = Math.min(Math.max(preferredIndex, 0), count - 1);
  const mainIndex = project.tracks.overlay.length;
  if (kind === 'audio') {
    if (safe <= mainIndex) return { insertIndex: mainIndex + 1, insertPosition: 'below' as const };
    return { insertIndex: direction === 'above' ? safe : safe + 1, insertPosition: direction };
  }
  const insertIndex = direction === 'above' ? safe : safe + 1;
  if (insertIndex > mainIndex) return { insertIndex: mainIndex, insertPosition: 'above' as const };
  return { insertIndex, insertPosition: direction };
}

/** `element` is the kind a track must accept; a new track is `overlay` or `audio` (never main). */
export function resolveTrackPlacement({ project, element, timeSpans, strategy }: { project: EditorProject; element: ElementKind; timeSpans: readonly PlacementTimeSpan[]; strategy: PlacementStrategy }): PlacementResult | null {
  const ordered = displayTracks(project);
  const newKind: 'overlay' | 'audio' = element === 'audio' ? 'audio' : 'overlay';
  const fits = (d: DisplayTrack | undefined): d is DisplayTrack => d !== undefined && canElementGoOnTrack(element, d.kind);
  const usable = (d: DisplayTrack | undefined): d is DisplayTrack => fits(d) && canPlaceTimeSpansOnTrack(d.track, timeSpans);
  const existing = (d: DisplayTrack, trackIndex: number): PlacementResult => {
    const first = timeSpans[0];
    const requested = first?.startTime ?? 0;
    const adjusted = enforceMainTrackStart({ project, targetTrackId: d.track.id, requestedStartTime: requested, excludeElementId: first?.excludeElementId });
    return { kind: 'existingTrack', trackId: d.track.id, trackIndex, trackKind: d.kind, ...(adjusted !== requested ? { adjustedStartTime: adjusted } : {}) };
  };
  const firstAvailable = () => ordered.findIndex((d) => usable(d));
  const fresh = (position: 'highest' | 'default'): PlacementResult => ({
    kind: 'newTrack',
    trackKind: newKind,
    insertIndex: position === 'highest' ? highestInsertIndex(project, newKind) : defaultInsertIndex(project, newKind),
    insertPosition: null,
  });

  if (strategy.type === 'explicit') {
    const i = ordered.findIndex((d) => d.track.id === strategy.trackId);
    const d = ordered[i];
    return i >= 0 && fits(d) ? existing(d, i) : null;
  }
  if (strategy.type === 'firstAvailable') {
    const i = firstAvailable();
    return i >= 0 ? existing(ordered[i]!, i) : fresh('highest');
  }
  if (strategy.type === 'preferIndex') {
    const preferred = ordered[strategy.trackIndex];
    const compatible = fits(preferred);
    if (!strategy.createNewTrackOnly && usable(preferred)) return existing(preferred, strategy.trackIndex);
    const dir = !compatible && strategy.verticalDragDirection ? (strategy.verticalDragDirection === 'up' ? 'above' : 'below') : strategy.hoverDirection;
    const { insertIndex, insertPosition } = preferredNewTrack(project, newKind, strategy.trackIndex, dir);
    return { kind: 'newTrack', trackKind: newKind, insertIndex, insertPosition };
  }
  if (strategy.type === 'aboveSource') {
    const aboveIndex = strategy.sourceTrackIndex - 1;
    const above = ordered[aboveIndex];
    if (usable(above)) return existing(above, aboveIndex);
    const i = firstAvailable();
    return i >= 0 ? existing(ordered[i]!, i) : fresh('highest');
  }
  return fresh(strategy.position);
}
