// Extract and recover a video clip's own audio (E5-T02c, A-E5-4), plus the volume/mute update (A-E6-9).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/audio-separation/index.ts (the extract/recover rule over Kine elements).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorProject } from '@kine/schema';
import type { Command } from '../commands/types';
import { canPlaceTimeSpansOnTrack } from '../timeline/placement/overlap';
import { buildEmptyTrack } from '../timeline/placement/track-factory';

type Video = Extract<EditorElement, { type: 'video' }>;
type Audio = Extract<EditorElement, { type: 'audio' }>;

const allTracks = (p: EditorProject) => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio];
const find = (p: EditorProject, id: string): EditorElement | undefined => allTracks(p).flatMap((t) => t.elements).find((e) => e.id === id);

function nextAudioId(p: EditorProject): string {
  const used = new Set(allTracks(p).flatMap((t) => t.elements.map((e) => e.id)));
  let n = 1;
  while (used.has(`audio-${n}`)) n++;
  return `audio-${n}`;
}

/** "Extract audio": the video's audio moves to an `audio` element on the first free audio track, else a new one at the bottom. */
export function extractAudioCommand(videoId: string): Command {
  return {
    label: 'Extract audio',
    apply(project) {
      const next = structuredClone(project);
      const v = find(next, videoId);
      if (v === undefined || v.type !== 'video' || v.sourceAudio === false) return null;
      const audio: Audio = {
        id: nextAudioId(next), name: v.name, type: 'audio', assetId: v.assetId,
        startTime: v.startTime, duration: v.duration, trimStart: v.trimStart, trimEnd: v.trimEnd, hidden: false, origin: 'user', muted: v.muted,
        ...(v.volume === undefined ? {} : { volume: v.volume }),
        ...(v.retime === undefined ? {} : { retime: structuredClone(v.retime) }),
      };
      const span = [{ startTime: audio.startTime, duration: audio.duration }];
      const free = next.tracks.audio.find((t) => canPlaceTimeSpansOnTrack(t, span));
      if (free !== undefined) free.elements.push(audio);
      else next.tracks.audio.push({ ...buildEmptyTrack('audio', next), elements: [audio] });
      (v as Video).sourceAudio = false;
      return { project: next, targets: [videoId, audio.id] };
    },
  };
}

/** "Recover audio": the video plays its own audio again; the extracted element stays (as upstream). */
export function recoverAudioCommand(videoId: string): Command {
  return {
    label: 'Recover audio',
    apply(project) {
      const next = structuredClone(project);
      const v = find(next, videoId);
      if (v === undefined || v.type !== 'video' || v.sourceAudio !== false) return null;
      v.sourceAudio = true;
      return { project: next, targets: [videoId] };
    },
  };
}

/** One committed Volume or Mute change on a video or audio element. */
export function updateAudioCommand(id: string, patch: { volume?: number; muted?: boolean }, label: string): Command {
  return {
    label,
    apply(project) {
      const next = structuredClone(project);
      const e = find(next, id);
      if (e === undefined || (e.type !== 'video' && e.type !== 'audio')) return null;
      let changed = false;
      if (patch.volume !== undefined && (e.volume ?? 0) !== patch.volume) { e.volume = patch.volume; changed = true; }
      if (patch.muted !== undefined && e.muted !== patch.muted) { e.muted = patch.muted; changed = true; }
      return changed ? { project: next, targets: [id] } : null;
    },
  };
}
