// The topmost visible element under a point (A-E6-3 order, A-E6-10).
// Ported in shape from opencut-classic (pinned cf5e79e9) apps/web/src/preview/hit-test.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorProject, EditorTrack } from '@kine/schema';
import type { Stage } from '../../render/geometry';
import { containsPoint, elementBounds, isVisual, type BoundsSources } from './bounds';
import type { Point } from './coords';

const byStart = (a: EditorElement, b: EditorElement) => a.startTime - b.startTime || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The elements drawn at `time`, bottom to top (the order of `buildRenderScene`). */
export function visibleAt(project: EditorProject, time: number): EditorElement[] {
  const out: EditorElement[] = [];
  const tracks: EditorTrack[] = [project.tracks.main, ...[...project.tracks.overlay].reverse()];
  for (const track of tracks) {
    if (track.hidden) continue;
    for (const e of [...track.elements].filter((x) => x.hidden !== true).sort(byStart)) {
      if (isVisual(e) && time >= e.startTime && time < e.startTime + e.duration) out.push(e);
    }
  }
  return out;
}

/** The id of the topmost element whose box holds the stage point, else null. */
export function hitTest(project: EditorProject, time: number, point: Point, stage: Stage, sources: BoundsSources): string | null {
  const list = visibleAt(project, time);
  for (let i = list.length - 1; i >= 0; i--) {
    if (containsPoint(elementBounds(list[i]!, stage, sources, time), point)) return list[i]!.id;
  }
  return null;
}
