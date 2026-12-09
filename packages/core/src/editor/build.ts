// Assembled-project builder (E1-T02a, A-E1-4): one main track in film order plus a marker per scene. Pure.
import { emptyEditorProject, msToTicks, snapToFrame, ticksPerFrame, type EditorElement, type EditorProject } from '@kine/schema';
import type { AssemblyEntry } from './assemble';

const pad = (n: number, w: number) => String(n).padStart(w, '0');

export type EditorVideoClip = Extract<EditorElement, { type: 'video' }>;

export const clipName = (e: AssemblyEntry): string => `S${pad(e.sceneNo, 3)}_SH${pad(e.shotNo, 2)}_T${pad(e.takeNo, 2)}`;
export const sceneMarkerLabel = (e: AssemblyEntry): string => `S${pad(e.sceneNo, 2)} · ${e.sceneTitle}`;
export const entryDuration = (e: AssemblyEntry, fps: 24 | 25 | 30): number =>
  Math.max(ticksPerFrame(fps), snapToFrame(msToTicks(e.durationMs), fps));

// The one place an auto clip is made from a plan entry (shared by build and reconcile).
export function makeClip(e: AssemblyEntry, fps: 24 | 25 | 30, id: string, startTime: number): EditorVideoClip {
  return {
    type: 'video',
    id,
    name: clipName(e),
    startTime,
    duration: entryDuration(e, fps),
    trimStart: 0,
    trimEnd: 0,
    hidden: false,
    muted: false,
    origin: 'auto',
    assetId: e.assetId,
    source: { shotId: e.shotId, cardId: e.cardId, takeId: e.takeId, assetId: e.assetId },
  };
}

export function buildAssembledProject(plan: { entries: AssemblyEntry[] }, fps: 24 | 25 | 30): EditorProject {
  const project = emptyEditorProject();
  let t = 0;
  const seen = new Set<string>();
  const elements: EditorElement[] = [];
  for (const e of plan.entries) {
    const clip = makeClip(e, fps, `clip-${e.shotId}`, t);
    if (!seen.has(e.sceneId)) {
      seen.add(e.sceneId);
      project.markers.push({ id: `scene-${e.sceneId}`, time: t, label: sceneMarkerLabel(e), sceneId: e.sceneId });
    }
    elements.push(clip);
    t += clip.duration;
  }
  project.tracks.main.elements = elements;
  return project;
}
