// Pacing lint on the timeline (V12-T04): subtitle hold, reading time, title hold. Universal (legibility), thresholds from the profile.
import type { DirectorProfile } from '@kine/schema';
import type { Timeline } from '../timeline/types';
import reading from './data/reading.json';

export const PACING_FALLBACKS = { minSubtitleHoldSec: 1.0, minTitleHoldSec: 2.0 } as const;

export type PacingFindingCode = 'subtitle_hold' | 'reading_time' | 'title_hold';
export interface PacingFinding { code: PacingFindingCode; sceneId: string; shotId: string; cutOrd: number; atSec: number; message: string }

const RATES = reading as Record<string, { unit: string; perSec: number }>;
const r1 = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);

export function pacingLint(tl: Timeline, profile: Pick<DirectorProfile, 'pacing'>, language: string | null | undefined): PacingFinding[] {
  const num = (k: string, fb: number): number => { const v = profile.pacing[k]; return typeof v === 'number' ? v : fb; };
  const minSub = num('minSubtitleHoldSec', PACING_FALLBACKS.minSubtitleHoldSec);
  const minTitle = num('minTitleHoldSec', PACING_FALLBACKS.minTitleHoldSec);
  const rate = (language !== null && language !== undefined && RATES[language] ? RATES[language] : RATES.en)!.perSec;
  const out: PacingFinding[] = [];
  for (const i of tl.items) {
    const len = i.end - i.start;
    const at = { sceneId: i.sceneId, shotId: i.shotId, cutOrd: i.cutOrd, atSec: i.start };
    if (i.kind === 'subtitle') {
      if (len < minSub) out.push({ code: 'subtitle_hold', ...at, message: `The subtitle shows ${r1(len)} s; it needs at least ${r1(minSub)} s` });
      const words = i.text.split(/\s+/).filter(Boolean).length;
      const need = words / rate;
      if (len < need) out.push({ code: 'reading_time', ...at, message: `The subtitle needs ${r1(need)} s to read; it shows ${r1(len)} s` });
    } else if (i.kind === 'title' && len < minTitle) {
      out.push({ code: 'title_hold', ...at, message: `The title shows ${r1(len)} s; it needs at least ${r1(minTitle)} s` });
    }
  }
  return out;
}
