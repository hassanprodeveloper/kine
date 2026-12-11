// Split command (E3-T03a, A-E3-3, A-E3-10).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/timeline/element/split-elements.ts and the split / split-left / split-right actions in actions/use-editor-actions.ts:221-300 (class command replaced by a pure Command; ids and trims follow Kine's schema).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, ticksPerFrame, type EditorElement, type EditorProject, type EditorTrack } from '@kine/schema';
import type { Command } from '../../commands/types';
import { rateOf } from '../../audio/retime';
import { splitAnimationsAtTime, type ElementAnimations } from '../../animation';

/** Set or drop `animations` on a copy of the element (the schema keeps the key absent when empty). */
function withAnimations(e: EditorElement, animations: ElementAnimations | undefined): EditorElement {
  const next = { ...e } as EditorElement & { animations?: ElementAnimations };
  if (animations === undefined) delete next.animations;
  else next.animations = animations;
  return next;
}

export type SplitKeep = 'both' | 'left' | 'right';
const LABELS: Record<SplitKeep, string> = { both: 'Split', left: 'Split and remove right', right: 'Split and remove left' };

const trackList = (p: EditorProject): EditorTrack[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio];

export function splitCommand({ at, keep }: { at: number; keep: SplitKeep }): Command {
  return {
    label: LABELS[keep],
    apply(project, ctx) {
      const t = snapToFrame(at, ctx.fps);
      const frame = ticksPerFrame(ctx.fps);
      const selected = new Set(ctx.selectedIds);
      const candidate = (e: EditorElement, track: EditorTrack): boolean => {
        if (e.type === 'placeholder') return false; // locked (A-E3-3)
        if (selected.size > 0 ? !selected.has(e.id) : track.hidden) return false;
        return t - e.startTime >= frame && e.startTime + e.duration - t >= frame;
      };
      const used = new Set(trackList(project).flatMap((tr) => tr.elements.map((e) => e.id)));
      const targets: string[] = [];
      const kept: string[] = [];
      const next = structuredClone(project);
      for (const track of trackList(next)) {
        track.elements = track.elements.flatMap((e): EditorElement[] => {
          if (!candidate(e, track)) return [e];
          let n = 2;
          while (used.has(`${e.id}-${n}`)) n++;
          const rightId = `${e.id}-${n}`;
          used.add(rightId);
          const leftDur = t - e.startTime;
          const rightDur = e.duration - leftDur;
          const rate = e.type === 'video' || e.type === 'audio' ? rateOf(e) : 1; // timeline ticks → source ticks
          const parts = splitAnimationsAtTime({ animations: (e as { animations?: ElementAnimations }).animations, splitTime: leftDur }); // keys are ticks from the element start (A-E7-9)
          const left = { ...withAnimations(e, parts.left), duration: leftDur, trimEnd: e.trimEnd + Math.round(rightDur * rate), origin: 'user' } as EditorElement;
          const right = { ...withAnimations(e, parts.right), id: rightId, startTime: t, duration: rightDur, trimStart: e.trimStart + Math.round(leftDur * rate), origin: 'user' } as EditorElement;
          targets.push(e.id, rightId);
          if (keep !== 'right') kept.push(e.id);
          if (keep !== 'left') kept.push(rightId);
          return keep === 'both' ? [left, right] : keep === 'left' ? [left] : [right];
        });
      }
      if (targets.length === 0) return null;
      return { project: next, targets, selection: kept };
    },
  };
}
