// Pure edit helpers for a shot's cuts (V7-T07, DL-105 (2)): every result keeps cuts tiling from 0 with no gap or overlap.
import type { ShotCut } from '@kine/schema';

export const MIN_CUT_SEC = 0.5;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const renumber = (cuts: readonly ShotCut[]): ShotCut[] => cuts.map((c, i) => ({ ...c, ord: i + 1 }));

/** Splits the last cut in half (rounded to 0.5 s); a last cut too short to split is left as it is. */
export function splitLast(cuts: readonly ShotCut[]): ShotCut[] {
  const last = cuts[cuts.length - 1];
  if (last === undefined) return [];
  let mid = last.startSec + Math.round((last.endSec - last.startSec) / 2 / MIN_CUT_SEC) * MIN_CUT_SEC;
  if (mid <= last.startSec) mid = last.startSec + MIN_CUT_SEC;
  if (mid >= last.endSec) return renumber(cuts);
  const head: ShotCut = { ...last, endSec: mid };
  const tail: ShotCut = { ...last, ord: last.ord + 1, startSec: mid, dialogue: null, refs: [] };
  return renumber([...cuts.slice(0, -1), head, tail]);
}

/** Removes cut `index`, giving its time to the previous cut (the first cut's to the next). One cut cannot be removed. */
export function removeCut(cuts: readonly ShotCut[], index: number): ShotCut[] {
  const cut = cuts[index];
  if (cut === undefined || cuts.length < 2) return renumber(cuts);
  const out = cuts.map((c) => ({ ...c }));
  if (index > 0) out[index - 1]!.endSec = cut.endSec;
  else out[1]!.startSec = cut.startSec;
  out.splice(index, 1);
  return renumber(out);
}

/** Sets the length of cut `index` (min 0.5 s); every later cut moves by the change, so the total changes by the delta. */
export function resizeCut(cuts: readonly ShotCut[], index: number, lengthSec: number): ShotCut[] {
  const cut = cuts[index];
  if (cut === undefined) return renumber(cuts);
  const length = Math.max(MIN_CUT_SEC, Number.isFinite(lengthSec) ? lengthSec : MIN_CUT_SEC);
  const delta = round3(cut.startSec + length - cut.endSec);
  return cuts.map((c, i) => {
    if (i < index) return { ...c };
    if (i === index) return { ...c, endSec: round3(c.startSec + length) };
    return { ...c, startSec: round3(c.startSec + delta), endSec: round3(c.endSec + delta) };
  });
}

export const totalSec = (cuts: readonly ShotCut[]): number => cuts[cuts.length - 1]?.endSec ?? 0;
