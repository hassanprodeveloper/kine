// Ripple diff (E3-T03a, A-E3-9).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/ripple/diff.ts (diffs track coverage instead of element ids, so split and trim share one rule).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';
import { removedRegions, shiftFor } from './shift';

type Tracks = EditorProject['tracks'];

export interface RippleAdjustment {
  trackId: string;
  elementId: string;
  newStartTime: number;
}

const trackList = (t: Tracks) => [t.main, ...t.overlay, ...t.audio];
const spans = (els: readonly { startTime: number; duration: number }[]) => els.map((e) => ({ start: e.startTime, end: e.startTime + e.duration }));

/**
 * Every element that starts at or after a stretch the edit emptied moves left by the width of those stretches,
 * on that track only. Call it for delete, trim and split; a move into or out of a track reads as a removal.
 */
export function computeRippleAdjustments(beforeTracks: Tracks, afterTracks: Tracks): RippleAdjustment[] {
  const before = new Map(trackList(beforeTracks).map((t) => [t.id, t]));
  const out: RippleAdjustment[] = [];
  for (const after of trackList(afterTracks)) {
    const prev = before.get(after.id);
    if (!prev) continue;
    const regions = removedRegions(spans(prev.elements), spans(after.elements));
    if (regions.length === 0) continue;
    for (const e of after.elements) {
      const shift = shiftFor(e.startTime, regions);
      if (shift > 0) out.push({ trackId: after.id, elementId: e.id, newStartTime: Math.max(0, e.startTime - shift) });
    }
  }
  return out;
}
