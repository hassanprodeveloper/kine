// Trim command (E3-T03a, A-E3-3, A-E3-11).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/timeline/element/update-elements.ts (class command replaced by a pure Command; members built from the Kine project).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorProject, EditorTrack } from '@kine/schema';
import type { Command } from '../../commands/types';
import { computeGroupResize } from '../group-resize/compute-resize';
import { rateOf } from '../../audio/retime';
import { clampAnimationsToDuration, shiftAnimations, type ElementAnimations } from '../../animation';
import type { ResizeMember, ResizeSide } from '../group-resize/types';

const trackList = (p: EditorProject): EditorTrack[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio];

function buildMembers(project: EditorProject, ids: readonly string[]): ResizeMember[] {
  const want = new Set(ids);
  const members: ResizeMember[] = [];
  for (const t of trackList(project)) {
    for (const e of t.elements) {
      if (!want.has(e.id) || e.type === 'placeholder') continue; // locked (A-E3-3)
      const end = e.startTime + e.duration;
      const others = t.elements.filter((o) => o.id !== e.id);
      const before = others.filter((o) => o.startTime + o.duration <= e.startTime).map((o) => o.startTime + o.duration);
      const after = others.filter((o) => o.startTime >= end).map((o) => o.startTime);
      members.push({
        id: e.id,
        type: e.type,
        startTime: e.startTime,
        duration: e.duration,
        trimStart: e.trimStart,
        trimEnd: e.trimEnd,
        ...(e.type === 'video' || e.type === 'audio' ? { rate: rateOf(e) } : {}),
        leftNeighborBound: before.length ? Math.max(...before) : null,
        rightNeighborBound: after.length ? Math.min(...after) : null,
      });
    }
  }
  return members;
}

/** `deltaTime` moves the dragged edge: positive is right (shrinks from the left, extends on the right). */
export function trimCommand({ ids, side, deltaTime }: { ids: readonly string[]; side: ResizeSide; deltaTime: number }): Command {
  return {
    label: 'Trim',
    apply(project, ctx) {
      const members = buildMembers(project, ids);
      if (members.length === 0) return null;
      const result = computeGroupResize({ members, side, deltaTime, fps: ctx.fps });
      if (result.deltaTime === 0) return null;
      const byId = new Map(result.updates.map((u) => [u.id, u]));
      const next = structuredClone(project);
      for (const t of trackList(next)) {
        t.elements = t.elements.map((e): EditorElement => {
          const u = byId.get(e.id);
          if (!u) return e;
          const moved = { ...e, startTime: u.startTime, duration: u.duration, trimStart: u.trimStart, trimEnd: u.trimEnd } as EditorElement;
          const old = (e as { animations?: ElementAnimations }).animations;
          if (old === undefined) return moved;
          // Keys stay on their source frames: a moved start shifts them by the opposite delta, then they are clamped to the new length (A-E7-9).
          const animations = clampAnimationsToDuration({ animations: shiftAnimations({ animations: old, delta: e.startTime - u.startTime }), duration: u.duration });
          const next = moved as EditorElement & { animations?: ElementAnimations };
          if (animations === undefined) delete next.animations;
          else next.animations = animations;
          return next;
        });
        t.elements.sort((a, b) => a.startTime - b.startTime);
      }
      return { project: next, targets: members.map((m) => m.id) };
    },
  };
}
