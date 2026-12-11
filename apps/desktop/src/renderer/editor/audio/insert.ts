// Insert an imported audio file as an `audio` element (E5-T04b, A-E5-8). Shared with the sound library (E5-T05b, `credit`).
import { snapToFrame, ticksPerFrame, TICKS_PER_SECOND, type EditorCredit, type EditorElement, type EditorProject } from '@kine/schema';
import type { Command } from '../commands/types';
import { canPlaceTimeSpansOnTrack } from '../timeline/placement/overlap';
import { buildEmptyTrack } from '../timeline/placement/track-factory';

export interface NewAudio {
  assetId: string;
  name: string;
  durationMs: number;
  credit?: EditorCredit;
}

function nextAudioId(p: EditorProject): string {
  const used = new Set([p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio].flatMap((t) => t.elements.map((e) => e.id)));
  let n = 1;
  while (used.has(`audio-${n}`)) n++;
  return `audio-${n}`;
}

/** One undoable insert at the frame-snapped playhead: the first audio track free over the span, else a new bottom audio track. */
export function insertAudioCommand({ assetId, name, durationMs, credit }: NewAudio): Command {
  return {
    label: 'Add audio',
    apply(project, ctx) {
      const next = structuredClone(project);
      const startTime = snapToFrame(ctx.currentTime, ctx.fps);
      const duration = Math.max(ticksPerFrame(ctx.fps), snapToFrame(Math.round((durationMs * TICKS_PER_SECOND) / 1000), ctx.fps));
      const audio: Extract<EditorElement, { type: 'audio' }> = {
        id: nextAudioId(next), name, type: 'audio', assetId, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'user',
        ...(credit === undefined ? {} : { credit }),
      };
      const span = [{ startTime, duration }];
      const free = next.tracks.audio.find((t) => canPlaceTimeSpansOnTrack(t, span));
      if (free !== undefined) free.elements.push(audio);
      else next.tracks.audio.push({ ...buildEmptyTrack('audio', next), elements: [audio] });
      return { project: next, targets: [audio.id], selection: [audio.id] };
    },
  };
}
