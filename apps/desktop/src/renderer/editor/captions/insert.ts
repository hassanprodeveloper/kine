// Insert captions as one undoable command (E8-T02a, A-E8-6). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/subtitles/insert.ts (AddTrack plus one insert per cue, one batch).
// Changed: a pure `apply` over the editor project; overlap push and the one-frame skip rule are Kine's.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { ticksPerFrame, type EditorProject } from '@kine/schema';
import type { Command } from '../commands/types';
import { buildEmptyTrack } from '../timeline/placement/track-factory';
import { buildCaptionElement, referenceStage, type CaptionElement } from './build';
import type { SubtitleCue } from './subtitles/types';

export const CAPTION_ID_PREFIX = 'caption-';
export const DEFAULT_ASPECT = 16 / 9;

export interface InsertCaptionsResult {
  inserted: number;
  skipped: number;
  trackId: string;
}
/** `result` is set by each `apply`. */
export interface InsertCaptionsCommand extends Command {
  result: InsertCaptionsResult | null;
}

const allTracks = (p: EditorProject) => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio];

function captionsTrackName(project: EditorProject): string {
  const names = new Set(project.tracks.overlay.map((t) => t.name));
  if (!names.has('Captions')) return 'Captions';
  let n = 2;
  while (names.has(`Captions ${n}`)) n++;
  return `Captions ${n}`;
}

/** `aspect` is the project `settings.aspect` as width over height (A-E1-8); it picks the reference stage. */
export function insertCaptionsCommand(cues: readonly SubtitleCue[], opts: { aspect?: number } = {}): InsertCaptionsCommand | null {
  if (cues.length === 0) return null;
  const cmd: InsertCaptionsCommand = {
    label: 'Add captions',
    result: null,
    apply(project, ctx) {
      const next = structuredClone(project);
      const stage = referenceStage(opts.aspect ?? DEFAULT_ASPECT);
      const frame = ticksPerFrame(ctx.fps);
      const track = buildEmptyTrack('overlay', next);
      track.name = captionsTrackName(next);
      const used = new Set(allTracks(next).flatMap((t) => t.elements.map((e) => e.id)));
      let n = 1;
      let prevEnd = 0;
      let skipped = 0;
      const placed: CaptionElement[] = [];
      const sorted = cues.map((c, i) => ({ c, i })).sort((a, b) => a.c.startTime - b.c.startTime || a.i - b.i);
      for (const { c } of sorted) {
        while (used.has(`${CAPTION_ID_PREFIX}${n}`)) n++;
        const el = buildCaptionElement({ n, cue: c, stage, fps: ctx.fps });
        const end = el.startTime + el.duration;
        const startTime = Math.max(el.startTime, prevEnd);
        if (end - startTime < frame) {
          skipped++;
          continue;
        }
        used.add(el.id);
        placed.push({ ...el, startTime, duration: end - startTime });
        prevEnd = end;
      }
      cmd.result = { inserted: placed.length, skipped, trackId: track.id };
      if (placed.length === 0) return null;
      track.elements.push(...placed);
      next.tracks.overlay.unshift(track);
      return { project: next, targets: placed.map((e) => e.id) };
    },
  };
  return cmd;
}
