// Marker commands (E3-T04, A-E3-14).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/scene/{toggle,remove}-bookmark.ts and timeline/bookmarks/utils.ts (`toggleBookmarkInArray`, `getFrameTime`); user markers have `sceneId: null`, scene markers are never touched.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame } from '@kine/schema';
import type { Command } from '../../commands/types';

/** Adds a user marker at the frame-snapped `at`, or removes the user marker already at that frame. */
export function toggleMarkerCommand(at: number): Command {
  return {
    label: 'Toggle marker',
    apply(project, ctx) {
      const time = snapToFrame(at, ctx.fps);
      const next = structuredClone(project);
      const existing = next.markers.findIndex((m) => m.sceneId === null && m.time === time);
      if (existing >= 0) {
        next.markers.splice(existing, 1);
        return { project: next, targets: [] };
      }
      const used = new Set(next.markers.map((m) => m.id));
      let n = 1;
      while (used.has(`marker-${n}`)) n++;
      next.markers.push({ id: `marker-${n}`, time, label: `Marker ${n}`, sceneId: null });
      return { project: next, targets: [] };
    },
  };
}

/** Removes a user marker; scene markers are refused. */
export function removeMarkerCommand(id: string): Command {
  return {
    label: 'Remove marker',
    apply(project) {
      const m = project.markers.find((x) => x.id === id);
      if (m === undefined || m.sceneId !== null) return null;
      const next = structuredClone(project);
      next.markers = next.markers.filter((x) => x.id !== id);
      return { project: next, targets: [] };
    },
  };
}
