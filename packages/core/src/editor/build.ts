// Assembled-project builder (E1-T02a, A-E1-4): one main track in film order plus a marker per scene. Pure.
import { emptyEditorProject, msToTicks, snapToFrame, ticksPerFrame, type EditorElement, type EditorProject } from '@kine/schema';
import type { AssemblyEntry, AssemblySkip } from './assemble';

const pad = (n: number, w: number) => String(n).padStart(w, '0');

export type EditorVideoClip = Extract<EditorElement, { type: 'video' }>;
export type EditorPlaceholder = Extract<EditorElement, { type: 'placeholder' }>;
export type AssemblyPlan = { entries: AssemblyEntry[]; skipped?: AssemblySkip[] };
export type FilmSlot = { entry: AssemblyEntry; skip?: undefined } | { skip: AssemblySkip; entry?: undefined };

export const clipName = (e: AssemblyEntry): string => `S${pad(e.sceneNo, 3)}_SH${pad(e.shotNo, 2)}_T${pad(e.takeNo, 2)}`;
export const placeholderName = (s: AssemblySkip): string => `S${pad(s.sceneNo, 3)}_SH${pad(s.shotNo, 2)}`;
export const sceneMarkerLabel = (e: { sceneNo: number; sceneTitle: string }): string => `S${pad(e.sceneNo, 2)} · ${e.sceneTitle}`;
export const entryDuration = (e: { durationMs: number }, fps: 24 | 25 | 30): number =>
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

// The "generating" slot for a shot without a ready take (E2-T02): same duration rule as a clip.
export function makePlaceholder(s: AssemblySkip, fps: 24 | 25 | 30, id: string, startTime: number): EditorPlaceholder {
  return {
    type: 'placeholder', id, name: placeholderName(s), startTime, duration: entryDuration(s, fps),
    trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: s.shotId, sceneId: s.sceneId,
  };
}

// Entries and skips merged in film order (scene index, then shot index; stable).
export function filmOrder(plan: AssemblyPlan): FilmSlot[] {
  const slots: FilmSlot[] = [...plan.entries.map((entry) => ({ entry })), ...(plan.skipped ?? []).map((skip) => ({ skip }))];
  const no = (x: FilmSlot): [number, number] => (x.entry ? [x.entry.sceneNo, x.entry.shotNo] : [x.skip!.sceneNo, x.skip!.shotNo]);
  return slots
    .map((slot, i) => ({ slot, i }))
    .sort((a, b) => no(a.slot)[0] - no(b.slot)[0] || no(a.slot)[1] - no(b.slot)[1] || a.i - b.i)
    .map((x) => x.slot);
}

export function buildAssembledProject(plan: AssemblyPlan, fps: 24 | 25 | 30): EditorProject {
  const project = emptyEditorProject();
  let t = 0;
  const seen = new Set<string>();
  const elements: EditorElement[] = [];
  for (const slot of filmOrder(plan)) {
    const e = slot.entry ?? slot.skip;
    const clip = slot.entry ? makeClip(slot.entry, fps, `clip-${e.shotId}`, t) : makePlaceholder(slot.skip, fps, `clip-${e.shotId}`, t);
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
