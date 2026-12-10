// Main track start (E3-T02a, A-E3-8).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/placement/main-track.ts (operates on the Kine project).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';

export function earliestMainStart(project: EditorProject, excludeElementId?: string): number | null {
  let earliest: number | null = null;
  for (const el of project.tracks.main.elements) {
    if (el.id === excludeElementId) continue;
    if (earliest === null || el.startTime < earliest) earliest = el.startTime;
  }
  return earliest;
}

/** The earliest main element starts at 0: a request at or before it becomes 0. Other tracks are untouched. */
export function enforceMainTrackStart({ project, targetTrackId, requestedStartTime, excludeElementId }: { project: EditorProject; targetTrackId: string; requestedStartTime: number; excludeElementId?: string }): number {
  if (project.tracks.main.id !== targetTrackId) return requestedStartTime;
  const earliest = earliestMainStart(project, excludeElementId);
  if (earliest === null || requestedStartTime <= earliest) return 0;
  return requestedStartTime;
}
