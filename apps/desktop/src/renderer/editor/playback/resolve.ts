// Which clip is on screen at a timeline time (E1-T04). Pure; ticks only. Main track, video and image elements.
import type { EditorElement, EditorProject } from '@kine/schema';

export interface ClipHit {
  element: EditorElement;
  /** Ticks into the source: trimStart + (t - startTime). */
  sourceTime: number;
}

const visible = (project: EditorProject): EditorElement[] =>
  project.tracks.main.elements.filter((e) => !e.hidden && (e.type === 'video' || e.type === 'image')).sort((a, b) => a.startTime - b.startTime);

/** The clip covering `t`; a boundary belongs to the later clip, the end belongs to none. */
export function clipAt(project: EditorProject, t: number): ClipHit | null {
  for (const element of visible(project)) {
    if (t >= element.startTime && t < element.startTime + element.duration) {
      return { element, sourceTime: element.trimStart + (t - element.startTime) };
    }
  }
  return null;
}

/** The first clip that starts after `t` (for preload). */
export function nextClip(project: EditorProject, t: number): EditorElement | null {
  return visible(project).find((e) => e.startTime > t) ?? null;
}
