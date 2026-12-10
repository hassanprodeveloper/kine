// Ripple shift maths (E3-T03a, A-E3-9).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/ripple/shift.ts (same idea over time regions).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.

/** A stretch of a track that was occupied before an edit and is empty after it. */
export interface RemovedRegion {
  start: number;
  end: number;
}

/** Sorted, merged parts of `before` that `after` no longer covers. Both lists are `[start, end)` spans. */
export function removedRegions(before: readonly RemovedRegion[], after: readonly RemovedRegion[]): RemovedRegion[] {
  const cover = [...after].sort((a, b) => a.start - b.start);
  const out: RemovedRegion[] = [];
  for (const b of [...before].sort((x, y) => x.start - y.start)) {
    let cursor = b.start;
    for (const a of cover) {
      if (a.end <= cursor || a.start >= b.end) continue;
      if (a.start > cursor) out.push({ start: cursor, end: a.start });
      cursor = Math.max(cursor, a.end);
      if (cursor >= b.end) break;
    }
    if (cursor < b.end) out.push({ start: cursor, end: b.end });
  }
  out.sort((a, b) => a.start - b.start);
  const merged: RemovedRegion[] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  return merged;
}

/** How far an element starting at `startTime` moves left: the total width of the removed regions that end at or before it. */
export function shiftFor(startTime: number, regions: readonly RemovedRegion[]): number {
  return regions.reduce((sum, r) => (r.end <= startTime ? sum + (r.end - r.start) : sum), 0);
}
