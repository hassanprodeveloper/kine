// Differ (V5-T06, DL-121): advisory, deterministic comparison of two treatments. Pure.
import type { Treatment } from '@kine/schema';
import stopwords from './data/stopwords.json';

export interface StructureFingerprint {
  structureName: string;
  tokens: string[];
  logline: Set<string>;
}

const STOP = new Set<string>(stopwords.en);
const contentWords = (text: string): Set<string> =>
  new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0 && !STOP.has(w)));

/** Beat kinds in order, each with its position as tenths of the film length (rounded down). */
export function structureFingerprint(treatment: Treatment, lengthSec: number | null): StructureFingerprint {
  const last = treatment.beats[treatment.beats.length - 1]?.atSec ?? 0;
  const length = lengthSec !== null && lengthSec > 0 ? lengthSec : last > 0 ? last : 1;
  return {
    structureName: treatment.structures[treatment.chosenIndex]?.name ?? '',
    tokens: treatment.beats.map((b) => `${b.kind}@${Math.floor((b.atSec / length) * 10 + 1e-9)}`),
    logline: contentWords(treatment.logline),
  };
}

const lcs = (a: string[], b: string[]): number => {
  let prev = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = x === b[j - 1] ? (prev[j - 1] ?? 0) + 1 : Math.max(prev[j] ?? 0, cur[j - 1] ?? 0);
    prev = cur;
  }
  return prev[b.length] ?? 0;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function differ(a: StructureFingerprint, b: StructureFingerprint): { structureScore: number; loglineScore: number } {
  const longer = Math.max(a.tokens.length, b.tokens.length);
  const base = longer === 0 ? 0 : lcs(a.tokens, b.tokens) / longer;
  // The chosen structure names add nothing to the score (card: plus 0 when they differ); they stay on the fingerprint for display.
  const structureScore = base;
  const inter = [...a.logline].filter((w) => b.logline.has(w)).length;
  const union = new Set([...a.logline, ...b.logline]).size;
  return { structureScore: round2(structureScore), loglineScore: union === 0 ? 0 : round2(inter / union) };
}

export const COPIED_STRUCTURE_AT = 0.8;
export const SIMILAR_LOGLINE_AT = 0.6;
