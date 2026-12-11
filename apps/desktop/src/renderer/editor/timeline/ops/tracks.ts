// Track commands (E3-T04, A-E3-13).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/timeline/track/{add-track,remove-track,toggle-track-mute,toggle-track-visibility}.ts and timeline/track-capabilities.ts (pure Commands; main cannot be removed; removing a track with linked clips records exclusions).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorProject, EditorTrack } from '@kine/schema';
import type { Command } from '../../commands/types';
import { buildEmptyTrack } from '../placement/track-factory';

const trackList = (p: EditorProject): EditorTrack[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio];
const key = (shotId: string, cardId: string) => `${shotId}\u0000${cardId}`;
const link = (e: EditorElement) => (e.type === 'video' ? e.source : null);

/** Overlay goes on top (index 0), audio at the end. Selection is unchanged. */
export function addTrackCommand(kind: 'overlay' | 'audio'): Command {
  return {
    label: kind === 'overlay' ? 'Add overlay track' : 'Add audio track',
    apply(project) {
      const next = structuredClone(project);
      const track = buildEmptyTrack(kind, next);
      if (kind === 'overlay') next.tracks.overlay.unshift(track);
      else next.tracks.audio.push(track);
      return { project: next, targets: [] };
    },
  };
}

/** Removes an overlay or audio track with its elements; the pair of a linked clip goes to `excluded` when no other linked element remains. */
export function removeTrackCommand(trackId: string): Command {
  return {
    label: 'Remove track',
    apply(project) {
      if (trackId === project.tracks.main.id) return null;
      const track = [...project.tracks.overlay, ...project.tracks.audio].find((t) => t.id === trackId);
      if (track === undefined) return null;
      const gone = new Set(track.elements.map((e) => e.id));
      const remaining = new Set(
        trackList(project).filter((t) => t.id !== trackId).flatMap((t) => t.elements).flatMap((e) => { const l = link(e); return l ? [key(l.shotId, l.cardId)] : []; })
      );
      const excluded = [...project.excluded];
      const seen = new Set(excluded.map((x) => key(x.shotId, x.cardId)));
      for (const e of track.elements) {
        const l = link(e);
        if (!l) continue;
        const k = key(l.shotId, l.cardId);
        if (remaining.has(k) || seen.has(k)) continue;
        seen.add(k);
        excluded.push({ shotId: l.shotId, cardId: l.cardId });
      }
      const next = structuredClone(project);
      next.tracks.overlay = next.tracks.overlay.filter((t) => t.id !== trackId);
      next.tracks.audio = next.tracks.audio.filter((t) => t.id !== trackId);
      next.excluded = excluded;
      return { project: next, targets: [...gone] };
    },
  };
}

function toggleFlag(trackId: string, flag: 'muted' | 'hidden', label: string): Command {
  return {
    label,
    apply(project) {
      const next = structuredClone(project);
      const t = trackList(next).find((x) => x.id === trackId);
      if (t === undefined) return null;
      t[flag] = !t[flag];
      return { project: next, targets: [] };
    },
  };
}

export const toggleTrackMuteCommand = (trackId: string): Command => toggleFlag(trackId, 'muted', 'Toggle track mute');
export const toggleTrackHiddenCommand = (trackId: string): Command => toggleFlag(trackId, 'hidden', 'Toggle track visibility');
