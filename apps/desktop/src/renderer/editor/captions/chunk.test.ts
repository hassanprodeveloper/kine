import { describe, expect, it } from 'vitest';
import { buildCaptionChunks } from './chunk';

describe('buildCaptionChunks', () => {
  it('splits into chunks of 3 words with proportional starts', () => {
    const c = buildCaptionChunks([{ text: 'one two three four five six', start: 0, end: 6 }]);
    expect(c.map((x) => x.text)).toEqual(['one two three', 'four five six']);
    expect(c[0]).toEqual({ text: 'one two three', startTime: 0, duration: 3 });
    expect(c[1]!.startTime).toBe(3);
  });
  it('honours wordsPerChunk', () => {
    expect(buildCaptionChunks([{ text: 'a b c d', start: 0, end: 4 }], { wordsPerChunk: 2 })).toHaveLength(2);
  });
  it('lifts a short chunk to the 0.8 s minimum', () => {
    const c = buildCaptionChunks([{ text: 'a b c', start: 0, end: 0.3 }]);
    expect(c[0]!.duration).toBe(0.8);
  });
  it('never overlaps across segments', () => {
    const c = buildCaptionChunks([
      { text: 'a b c', start: 0, end: 0.3 },
      { text: 'd e f', start: 0.4, end: 1 },
    ]);
    expect(c[1]!.startTime).toBe(0.8);
    expect(c[0]!.startTime + c[0]!.duration).toBeLessThanOrEqual(c[1]!.startTime);
  });
  it('skips blank segments', () => {
    expect(buildCaptionChunks([{ text: '   ', start: 0, end: 1 }])).toEqual([]);
  });
});
