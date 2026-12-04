// Chunked `script.extract` (DL-27, Q-1-K1, Q-1-114): pre-split deterministically on scene headings, merge in code.
// Pure functions; `script-extract.ts` orchestrates them with the runner's `runChunks`.
import type { ExtractedSequence, ExtractedSubject, ScriptExtractOutput } from '@kine/schema';

/** Largest scene count per chunk (DL-27). */
export const MAX_SCENES_PER_CHUNK = 25;
/** Scripts up to this many headings stay a single call (DL-27 "~30 scenes"). */
export const SINGLE_CALL_MAX_SCENES = 30;

/** Standard sluglines (Q-1-114 (4)): after trim, case-insensitive. */
const HEADING = /^\s*(?:INT\.\s*\/\s*EXT\.|EXT\.\s*\/\s*INT\.|INT\.|EXT\.|I\/E\b)/i;

/**
 * Splits at heading lines into at most `max` headings per chunk, as evenly as possible (120 headings -> 5 x 24).
 * Text before the first heading goes to the first chunk. At most 30 headings, or none, stays one chunk.
 * Chunks concatenate back to the exact input.
 */
export function splitScriptIntoChunks(text: string, max: number = MAX_SCENES_PER_CHUNK): string[] {
  const lines = text.split(/(?<=\n)/);
  const headings: number[] = [];
  lines.forEach((l, i) => {
    if (HEADING.test(l)) headings.push(i);
  });
  if (headings.length === 0 || headings.length <= Math.max(SINGLE_CALL_MAX_SCENES, max)) return [text];
  const n = Math.ceil(headings.length / max);
  const per = Math.ceil(headings.length / n);
  const chunks: string[] = [];
  for (let c = 0; c < n; c++) {
    const from = c === 0 ? 0 : headings[c * per]!;
    const to = c === n - 1 || (c + 1) * per >= headings.length ? lines.length : headings[(c + 1) * per]!;
    if (from >= to && c > 0) continue;
    chunks.push(lines.slice(from, to).join(''));
  }
  return chunks;
}

/** Copy without the model's `missing` (never read, P10-f). */
function omitMissing<T extends { missing?: string[] | undefined }>(o: T, number?: number): Omit<T, 'missing'> {
  const copy: T = { ...o, ...(number !== undefined ? { number } : {}) };
  delete copy.missing;
  return copy;
}

const key = (name: string): string => name.trim().toLowerCase();

/**
 * Concatenates chunk results: scenes renumbered 1..N by chunk then scene order; subjects de-duplicated by
 * case-insensitive name (first spelling kept, null fields filled from later chunks) with `firstSceneNumber` = the
 * minimum global number. A model-supplied `missing` is dropped: it is recomputed from nulls at persistence (P10-f).
 */
export function mergeExtractResults(parts: ScriptExtractOutput[]): ScriptExtractOutput {
  const scenes: ScriptExtractOutput['scenes'] = [];
  const byName = new Map<string, ExtractedSubject>();
  const sequences: ExtractedSequence[] = [];
  let anySequences = false;
  for (const part of parts) {
    const sorted = part.scenes.map((s, i) => ({ s, i })).sort((a, b) => a.s.number - b.s.number || a.i - b.i).map((x) => x.s);
    const offset = scenes.length;
    const globalOf = (local: number): number => {
      const pos = sorted.findIndex((s) => s.number === local);
      return offset + (pos >= 0 ? pos + 1 : Math.max(1, Math.min(local, sorted.length)));
    };
    sorted.forEach((s, i) => {
      scenes.push(omitMissing(s, offset + i + 1));
    });
    if (part.sequences !== undefined) anySequences = true;
    const listed = new Set<number>();
    for (const q of part.sequences ?? []) {
      const nums = q.sceneNumbers.map(globalOf);
      q.sceneNumbers.forEach((n) => listed.add(n));
      const last = sequences.at(-1);
      // 08 §7: a sequence continuing across a chunk border (same title and act label) joins the previous one.
      if (last !== undefined && sequences.length > 0 && last.title === q.title && last.actLabel === q.actLabel && nums.length > 0 && last.sceneNumbers.at(-1) === offset) {
        last.sceneNumbers.push(...nums);
      } else sequences.push({ ...q, sceneNumbers: nums });
    }
    // A scene listed in no sequence joins the sequence of the scene before it (the first when none).
    if (part.sequences !== undefined) {
      sorted.forEach((s, i) => {
        if (listed.has(s.number)) return;
        const g = offset + i + 1;
        const home = sequences.find((q) => q.sceneNumbers.includes(g - 1)) ?? sequences[0];
        if (home !== undefined) home.sceneNumbers.push(g);
      });
    }
    for (const subj of part.subjects) {
      const rest = omitMissing(subj);
      const first = globalOf(subj.firstSceneNumber);
      const k = key(subj.name);
      const prev = byName.get(k);
      if (prev === undefined) {
        byName.set(k, { ...rest, firstSceneNumber: first });
        continue;
      }
      const fill = <F extends 'role' | 'ageRange' | 'look' | 'personality' | 'voiceDescription'>(f: F): ExtractedSubject[F] => prev[f] ?? rest[f];
      byName.set(k, {
        ...prev,
        role: fill('role'),
        ageRange: fill('ageRange'),
        look: fill('look'),
        personality: fill('personality'),
        voiceDescription: fill('voiceDescription'),
        firstSceneNumber: Math.min(prev.firstSceneNumber, first),
        inferred: (['role', 'ageRange', 'look', 'personality', 'voiceDescription'] as const).filter((f) =>
          (prev[f] !== null ? prev.inferred : rest.inferred)?.includes(f),
        ),
      });
    }
  }
  for (const q of sequences) q.sceneNumbers.sort((a, b) => a - b);
  return { ...(anySequences ? { sequences } : {}), scenes, subjects: [...byName.values()] };
}
