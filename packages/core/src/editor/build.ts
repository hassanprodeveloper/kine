// Assembled-project builder (E1-T02a, A-E1-4): one main track in film order plus a marker per scene. Pure.
import { emptyEditorProject, msToTicks, snapToFrame, ticksPerFrame, type EditorElement, type EditorProject } from '@kine/schema';
import type { AssemblyEntry } from './assemble';

const pad = (n: number, w: number) => String(n).padStart(w, '0');

export function buildAssembledProject(plan: { entries: AssemblyEntry[] }, fps: 24 | 25 | 30): EditorProject {
  const project = emptyEditorProject();
  const frame = ticksPerFrame(fps);
  let t = 0;
  const seen = new Set<string>();
  const elements: EditorElement[] = [];
  for (const e of plan.entries) {
    const duration = Math.max(frame, snapToFrame(msToTicks(e.durationMs), fps));
    if (!seen.has(e.sceneId)) {
      seen.add(e.sceneId);
      project.markers.push({ id: `scene-${e.sceneId}`, time: t, label: `S${pad(e.sceneNo, 2)} · ${e.sceneTitle}`, sceneId: e.sceneId });
    }
    elements.push({
      type: 'video',
      id: `clip-${e.shotId}`,
      name: `S${pad(e.sceneNo, 3)}_SH${pad(e.shotNo, 2)}_T${pad(e.takeNo, 2)}`,
      startTime: t,
      duration,
      trimStart: 0,
      trimEnd: 0,
      hidden: false,
      muted: false,
      origin: 'auto',
      assetId: e.assetId,
      source: { shotId: e.shotId, cardId: e.cardId, takeId: e.takeId, assetId: e.assetId },
    });
    t += duration;
  }
  project.tracks.main.elements = elements;
  return project;
}
