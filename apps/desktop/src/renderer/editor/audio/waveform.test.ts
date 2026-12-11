import { describe, expect, it } from 'vitest';
import { TICKS_PER_SECOND, type EditorWaveform } from '@kine/schema';
import { bucketsForClip, summarize, type BufferLike, type WaveformChunk } from './waveform';

const RATE = 8000;
function buf(channels: number[][]): BufferLike {
  return { numberOfChannels: channels.length, sampleRate: RATE, length: channels[0]!.length, getChannelData: (c) => Float32Array.from(channels[c]!) };
}
async function* of(...chunks: WaveformChunk[]): AsyncIterable<WaveformChunk> {
  for (const c of chunks) yield c;
}
const fill = (n: number, v: number) => Array.from({ length: n }, () => v);

describe('summarize', () => {
  it('a constant 0.5 signal gives 128s', async () => {
    const s = await summarize(of({ buffer: buf([fill(RATE, 0.5)]), timestamp: 0 }), 1000);
    expect(s).toMatchObject({ version: 1, bucketsPerSecond: 100, durationMs: 1000 });
    expect(s!.peaks).toHaveLength(100);
    expect(new Set(s!.peaks)).toEqual(new Set([128]));
  });
  it('silence gives 0s', async () => {
    const s = await summarize(of({ buffer: buf([fill(RATE, 0)]), timestamp: 0 }), 1000);
    expect(new Set(s!.peaks)).toEqual(new Set([0]));
  });
  it('two channels take the max, of the absolute value', async () => {
    const s = await summarize(of({ buffer: buf([fill(RATE, 0.25), fill(RATE, -1)]), timestamp: 0 }), 1000);
    expect(new Set(s!.peaks)).toEqual(new Set([255]));
  });
  it('a 1 s sine then 1 s silence gives 100 high then 100 zero buckets, across chunks', async () => {
    const sine = Array.from({ length: RATE }, (_, i) => 0.501 * Math.sin((2 * Math.PI * 440 * i) / RATE));
    const s = await summarize(of({ buffer: buf([sine]), timestamp: 0 }, { buffer: buf([fill(RATE, 0)]), timestamp: 1 }), 2000);
    expect(s!.peaks).toHaveLength(200);
    expect(s!.peaks.slice(0, 100).every((p) => p >= 120 && p <= 128)).toBe(true);
    expect(s!.peaks.slice(100).every((p) => p === 0)).toBe(true);
  });
  it('takes the duration from the last chunk when it is null', async () => {
    const s = await summarize(of({ buffer: buf([fill(RATE, 1)]), timestamp: 0 }), null);
    expect(s).toMatchObject({ durationMs: 1000 });
    expect(s!.peaks).toHaveLength(100);
  });
  it('is null above 360 000 peaks', async () => {
    expect(await summarize(of(), 3_600_010)).toBeNull();
  });
});

describe('bucketsForClip', () => {
  const summary: EditorWaveform = { version: 1, bucketsPerSecond: 100, durationMs: 2000, peaks: [...fill(100, 255), ...fill(100, 0)] };
  const ticksPerPx = TICKS_PER_SECOND / 50; // zoom 1
  it('slices the clip from its source start', () => {
    const bars = bucketsForClip(summary, { startTime: 0, trimStart: 0 }, 0, 100, 4, ticksPerPx);
    expect(bars).toEqual([1, 1, 0, 0]);
  });
  it('honours trimStart', () => {
    const bars = bucketsForClip(summary, { startTime: 0, trimStart: TICKS_PER_SECOND }, 0, 100, 4, ticksPerPx);
    expect(bars).toEqual([0, 0, 0, 0]);
    const half = bucketsForClip(summary, { startTime: 0, trimStart: TICKS_PER_SECOND / 2 }, 0, 100, 4, ticksPerPx);
    expect(half).toEqual([1, 0, 0, 0]);
  });
  it('rate 2 reads twice as far into the source, 0.5 half as far', () => {
    const bars = bucketsForClip(summary, { startTime: 0, trimStart: 0, retime: { rate: 2 } }, 0, 100, 4, ticksPerPx);
    expect(bars).toEqual([1, 0, 0, 0]);
    const slow = bucketsForClip(summary, { startTime: 0, trimStart: 0, retime: { rate: 0.5 } }, 0, 100, 4, ticksPerPx);
    expect(slow).toEqual([1, 1, 1, 1]);
  });
});
