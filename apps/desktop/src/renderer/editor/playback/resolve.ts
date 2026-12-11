// Which clip is on screen at a timeline time (E1-T04, E3-T04). Pure; ticks only. The topmost visible video or image: overlay tracks (index 0 first), then main (A-E3-13).
import type { EditorElement, EditorProject, EditorTrack } from '@kine/schema';
import { sourceAt } from '../audio/retime';

export interface ClipHit {
  element: EditorElement;
  /** The track the element is on (the audio manager reads its `muted`). */
  track: EditorTrack;
  /** Ticks into the source: trimStart + (t - startTime) × rate. */
  sourceTime: number;
}

const drawn = (e: EditorElement) => !e.hidden && (e.type === 'video' || e.type === 'image');

/** Visible tracks, topmost first, each with its drawn elements by start time. */
const layers = (project: EditorProject): { track: EditorTrack; elements: EditorElement[] }[] =>
  [...project.tracks.overlay, project.tracks.main]
    .filter((t) => !t.hidden)
    .map((track) => ({ track, elements: track.elements.filter(drawn).sort((a, b) => a.startTime - b.startTime) }));

/** The topmost clip covering `t`; a boundary belongs to the later clip, the end belongs to none. */
export function clipAt(project: EditorProject, t: number): ClipHit | null {
  for (const { track, elements } of layers(project)) {
    for (const element of elements) {
      if (t >= element.startTime && t < element.startTime + element.duration) {
        return { element, track, sourceTime: sourceAt(element, t) };
      }
    }
  }
  return null;
}

/** The first clip that starts after `t`, on any visible track (for preload). */
export function nextClip(project: EditorProject, t: number): EditorElement | null {
  let best: EditorElement | null = null;
  for (const { elements } of layers(project)) {
    const e = elements.find((x) => x.startTime > t);
    if (e !== undefined && (best === null || e.startTime < best.startTime)) best = e;
  }
  return best;
}
