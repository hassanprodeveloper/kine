// Move and nudge commands (E3-T02a, A-E3-1, A-E3-3).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/timeline/element/move-elements.ts (class command replaced by a pure Command; track creation and element move applied over the Kine project; nudge is new).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { ticksPerFrame, type EditorElement, type EditorProject, type EditorTrack } from '@kine/schema';
import type { Command } from '../../commands/types';
import { buildMoveGroup } from '../group-move/build-group';
import { resolveGroupMove } from '../group-move/resolve-move';
import type { PlannedTrackCreation } from '../group-move/types';

const allElements = (p: EditorProject): EditorElement[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio].flatMap((t) => t.elements);

/** Placeholders are locked (A-E3-3): not movable. Unknown ids are dropped. */
function movableIds(project: EditorProject, ids: readonly string[]): string[] {
  const byId = new Map(allElements(project).map((e) => [e.id, e]));
  return [...new Set(ids)].filter((id) => {
    const e = byId.get(id);
    return e !== undefined && e.type !== 'placeholder';
  });
}

const byStart = (a: EditorElement, b: EditorElement) => a.startTime - b.startTime;

function insertTrack(p: EditorProject, c: PlannedTrackCreation): void {
  const track: EditorTrack = { id: c.id, name: `${c.kind === 'overlay' ? 'Overlay' : 'Audio'} ${c.id.slice(c.id.indexOf('-') + 1)}`, muted: false, hidden: false, elements: [] };
  if (c.kind === 'audio') {
    const at = Math.max(0, Math.min(c.index - p.tracks.overlay.length - 1, p.tracks.audio.length));
    p.tracks.audio.splice(at, 0, track);
  } else {
    p.tracks.overlay.splice(Math.max(0, Math.min(c.index, p.tracks.overlay.length)), 0, track);
  }
}

export function moveCommand({ ids, anchorId, targetTrackIndex, startTime }: { ids: readonly string[]; anchorId: string; targetTrackIndex: number; startTime: number }): Command {
  return {
    label: 'Move',
    apply(project, ctx) {
      const movable = movableIds(project, ids);
      if (!movable.includes(anchorId)) return null;
      const group = buildMoveGroup({ project, ids: movable, anchorId });
      if (!group) return null;
      const plan = resolveGroupMove({ project, group, anchorTargetTrackIndex: targetTrackIndex, anchorStartTime: startTime, fps: ctx.fps });
      if (!plan) return null;
      const byId = new Map(allElements(project).map((e) => [e.id, e]));
      const changed = plan.createTracks.length > 0 || plan.moves.some((m) => m.sourceTrackId !== m.targetTrackId || m.newStartTime !== byId.get(m.elementId)!.startTime);
      if (!changed) return null;

      const next = structuredClone(project);
      for (const c of [...plan.createTracks].sort((a, b) => a.index - b.index)) insertTrack(next, c);
      const moving = new Set(plan.moves.map((m) => m.elementId));
      const incoming = new Map<string, EditorElement[]>();
      for (const m of plan.moves) incoming.set(m.targetTrackId, [...(incoming.get(m.targetTrackId) ?? []), { ...byId.get(m.elementId)!, startTime: m.newStartTime } as EditorElement]);
      const update = (t: EditorTrack): EditorTrack => ({ ...t, elements: [...t.elements.filter((e) => !moving.has(e.id)), ...(incoming.get(t.id) ?? [])].sort(byStart) });
      next.tracks.main = update(next.tracks.main);
      next.tracks.overlay = next.tracks.overlay.map(update);
      next.tracks.audio = next.tracks.audio.map(update);
      return { project: next, targets: movable, selection: movable };
    },
  };
}

/** Shifts the movable selected elements by whole frames on their own tracks, clamped at 0 for the whole group; refused on any overlap. */
export function nudgeCommand({ ids, frames }: { ids: readonly string[]; frames: number }): Command {
  return {
    label: 'Nudge',
    apply(project, ctx) {
      const movable = new Set(movableIds(project, ids));
      if (movable.size === 0) return null;
      const members = allElements(project).filter((e) => movable.has(e.id));
      const minStart = Math.min(...members.map((e) => e.startTime));
      const delta = Math.max(frames * ticksPerFrame(ctx.fps), -minStart);
      if (delta === 0) return null;
      const next = structuredClone(project);
      const update = (t: EditorTrack): EditorTrack => {
        const elements = t.elements.map((e) => (movable.has(e.id) ? ({ ...e, startTime: e.startTime + delta } as EditorElement) : e)).sort(byStart);
        return { ...t, elements };
      };
      next.tracks.main = update(next.tracks.main);
      next.tracks.overlay = next.tracks.overlay.map(update);
      next.tracks.audio = next.tracks.audio.map(update);
      for (const t of [next.tracks.main, ...next.tracks.overlay, ...next.tracks.audio]) {
        for (let i = 1; i < t.elements.length; i++) if (t.elements[i - 1]!.startTime + t.elements[i - 1]!.duration > t.elements[i]!.startTime) return null;
      }
      return { project: next, targets: [...movable] };
    },
  };
}
