import { describe, expect, it } from 'vitest';
import { PACING_FALLBACKS, pacingLint } from './pacing';
import type { Timeline, TimelineItem } from '../timeline/types';

const at = { sceneId: 's', shotId: 'h', cutOrd: 0 };
const sub = (start: number, end: number, text = 'hi'): TimelineItem => ({ kind: 'subtitle', ...at, start, end, text });
const tl = (...items: TimelineItem[]): Timeline => ({ items, orphans: [], durationSec: 10 });
const codes = (t: Timeline, pacing: Record<string, number | null> = {}, lang: string | null = 'en') => pacingLint(t, { pacing }, lang).map((f) => f.code);

describe('pacingLint', () => {
  it('has the fallbacks', () => expect(PACING_FALLBACKS).toEqual({ minSubtitleHoldSec: 1.0, minTitleHoldSec: 2.0 }));
  it('flags a 0.8 s subtitle with the fallback and a profile 1.0', () => {
    expect(codes(tl(sub(0, 0.8)))).toEqual(['subtitle_hold']);
    expect(codes(tl(sub(0, 0.8)), { minSubtitleHoldSec: 1.0 })).toEqual(['subtitle_hold']);
    expect(pacingLint(tl(sub(0, 0.8)), { pacing: {} }, 'en')[0]!.message).toBe('The subtitle shows 0.8 s; it needs at least 1.0 s');
  });
  it('a profile override 0.5 removes it; null falls back', () => {
    expect(codes(tl(sub(0, 0.8)), { minSubtitleHoldSec: 0.5 })).toEqual([]);
    expect(codes(tl(sub(0, 0.8)), { minSubtitleHoldSec: null })).toEqual(['subtitle_hold']);
  });
  const words = (n: number) => Array.from({ length: n }, () => 'w').join(' ');
  it('reading time: 12 words in 3 s flagged, 9 words not', () => {
    expect(codes(tl(sub(0, 3, words(12))))).toEqual(['reading_time']);
    expect(codes(tl(sub(0, 3, words(9))))).toEqual([]);
  });
  it('unknown language uses en', () => expect(codes(tl(sub(0, 3, words(12))), {}, 'xx')).toEqual(['reading_time']));
  it('flags a 1.5 s title', () => {
    expect(codes(tl({ kind: 'title', ...at, start: 0, end: 1.5, text: 'T' }))).toEqual(['title_hold']);
  });
});
