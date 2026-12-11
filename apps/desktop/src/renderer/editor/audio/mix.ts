// Audio mix model (E5-T02b, A-E5-3): which elements are audible, at which gain, over which span. Pure; preview and export share it.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/audio-state.ts (`clampDb`, `dBToLinear`).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { sourceAt, rateOf, keepsPitch } from './retime';
import { VOLUME_DB_MAX, VOLUME_DB_MIN, type EditorElement, type EditorProject } from '@kine/schema';

export const dbToGain = (db: number): number => 10 ** (Math.max(VOLUME_DB_MIN, Math.min(VOLUME_DB_MAX, db)) / 20);

type Track = EditorProject['tracks']['main'];
export interface Audible {
  element: EditorElement;
  track: Track;
  gain: number;
}

export interface AudioSpan {
  assetId: string;
  gain: number;
  timelineFrom: number;
  timelineTo: number;
  /** Source ticks at `timelineFrom`. */
  sourceFrom: number;
  /** Source ticks per timeline tick (E5-T04a). */
  rate: number;
  /** Time-stretch instead of resample (E5-T04c). */
  keepPitch: boolean;
}

export function audibleElements(project: EditorProject): Audible[] {
  const out: Audible[] = [];
  const tracks = [project.tracks.main, ...project.tracks.overlay, ...project.tracks.audio];
  for (const track of tracks) {
    if (track.muted || track.hidden) continue;
    for (const element of track.elements) {
      if (element.hidden) continue;
      if (element.type === 'video') {
        if (element.muted || element.sourceAudio === false) continue;
      } else if (element.type === 'audio') {
        if (element.muted) continue;
      } else continue;
      out.push({ element, track, gain: dbToGain(element.volume ?? 0) });
    }
  }
  return out;
}

export function audioSpans(project: EditorProject, from: number, to: number): AudioSpan[] {
  const spans: AudioSpan[] = [];
  for (const { element, gain } of audibleElements(project)) {
    if (element.type !== 'video' && element.type !== 'audio') continue;
    const timelineFrom = Math.max(from, element.startTime);
    const timelineTo = Math.min(to, element.startTime + element.duration);
    if (timelineFrom >= timelineTo) continue;
    spans.push({ assetId: element.assetId, gain, timelineFrom, timelineTo, sourceFrom: sourceAt(element, timelineFrom), rate: rateOf(element), keepPitch: keepsPitch(element) });
  }
  return spans;
}
