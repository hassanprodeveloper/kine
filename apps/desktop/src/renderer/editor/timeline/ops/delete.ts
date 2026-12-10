// Delete command (E3-T03a, A-E3-3, A-E3-5).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/timeline/element/delete-elements.ts (class command replaced by a pure Command; exclusions for linked clips are new).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorProject, EditorTrack } from '@kine/schema';
import type { Command } from '../../commands/types';

const trackList = (p: EditorProject): EditorTrack[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio];
const key = (shotId: string, cardId: string) => `${shotId}\u0000${cardId}`;
const link = (e: EditorElement) => (e.type === 'video' ? e.source : null);

/** Removes the selected unlocked elements. The pair of a linked clip goes to `excluded` when no other linked element remains. */
export function deleteCommand(): Command {
  return {
    label: 'Delete',
    apply(project, ctx) {
      const want = new Set(ctx.selectedIds);
      const removed = trackList(project).flatMap((t) => t.elements).filter((e) => want.has(e.id) && e.type !== 'placeholder');
      if (removed.length === 0) return null;
      const gone = new Set(removed.map((e) => e.id));
      const remaining = new Set(trackList(project).flatMap((t) => t.elements).filter((e) => !gone.has(e.id)).flatMap((e) => { const l = link(e); return l ? [key(l.shotId, l.cardId)] : []; }));
      const excluded = [...project.excluded];
      const seen = new Set(excluded.map((x) => key(x.shotId, x.cardId)));
      for (const e of removed) {
        const l = link(e);
        if (!l) continue;
        const k = key(l.shotId, l.cardId);
        if (remaining.has(k) || seen.has(k)) continue;
        seen.add(k);
        excluded.push({ shotId: l.shotId, cardId: l.cardId });
      }
      const next = structuredClone(project);
      for (const t of trackList(next)) t.elements = t.elements.filter((e) => !gone.has(e.id));
      next.excluded = excluded;
      return { project: next, targets: [], selection: [] };
    },
  };
}
