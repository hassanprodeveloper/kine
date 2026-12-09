// Pure editor selectors (E1-T02b). No DOM, no store.
import type { EditorElement, EditorProject } from '@kine/schema';

export function allElements(project: EditorProject): EditorElement[] {
  const { main, overlay, audio } = project.tracks;
  return [main, ...overlay, ...audio].flatMap((t) => t.elements);
}

/** The end of the last element on any track, in ticks. */
export function projectDuration(project: EditorProject): number {
  return allElements(project).reduce((end, e) => Math.max(end, e.startTime + e.duration), 0);
}

export function clipCount(project: EditorProject): number {
  return allElements(project).length;
}

export function elementById(project: EditorProject, id: string): EditorElement | undefined {
  return allElements(project).find((e) => e.id === id);
}

/** The scene whose marker is the last one at or before the element's start (A-E1-4 scene group); null when none. */
export function sceneOf(project: EditorProject, elementId: string): string | null {
  const el = elementById(project, elementId);
  if (el === undefined) return null;
  let scene: string | null = null;
  let at = -1;
  for (const m of project.markers) {
    if (m.sceneId !== null && m.time <= el.startTime && m.time >= at) {
      scene = m.sceneId;
      at = m.time;
    }
  }
  return scene;
}
