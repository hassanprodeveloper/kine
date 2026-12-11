// Waveform summary (E5-T03b, A-E5-5): 100 peak buckets per second from decoded audio, and the per-bar slice of a clip.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/media/waveform-summary.ts (`computePeakBuckets`, `buildWaveformSampleBuckets`).
// Changed: integer ticks instead of float seconds, a Kine `EditorWaveform` result, and `null` above the stored limit.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND, type EditorWaveform } from '@kine/schema';
import { rateOf } from './retime';

export const BUCKETS_PER_SECOND = 100;
/** `EditorWaveformSchema` stores at most this many peaks. */
export const MAX_PEAKS = 360_000;

/** What `summarize` reads of an `AudioBuffer`. */
export interface BufferLike {
  numberOfChannels: number;
  sampleRate: number;
  length: number;
  getChannelData(channel: number): Float32Array;
}
export interface WaveformChunk {
  buffer: BufferLike;
  /** Seconds in the source. */
  timestamp: number;
}

/**
 * The summary of a decoded source: per 10 ms bucket the largest absolute sample over all channels, `round(peak × 255)`.
 * `durationMs` null takes the end of the last chunk. Null when the source needs more than `MAX_PEAKS` buckets.
 */
export async function summarize(chunks: AsyncIterable<WaveformChunk>, durationMs: number | null): Promise<EditorWaveform | null> {
  if (durationMs !== null && Math.ceil((durationMs * BUCKETS_PER_SECOND) / 1000) > MAX_PEAKS) return null;
  let peaks = new Float32Array(durationMs === null ? 0 : Math.ceil((durationMs * BUCKETS_PER_SECOND) / 1000));
  let endSec = 0;
  for await (const { buffer, timestamp } of chunks) {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    endSec = Math.max(endSec, timestamp + buffer.length / buffer.sampleRate);
    if (durationMs === null) {
      const need = Math.ceil(endSec * BUCKETS_PER_SECOND);
      if (need > MAX_PEAKS) return null;
      if (need > peaks.length) {
        const grown = new Float32Array(need);
        grown.set(peaks);
        peaks = grown;
      }
    }
    for (let i = 0; i < buffer.length; i++) {
      const bucket = Math.floor((timestamp + i / buffer.sampleRate) * BUCKETS_PER_SECOND);
      if (bucket < 0 || bucket >= peaks.length) continue;
      for (const data of channels) {
        const v = Math.abs(data[i] ?? 0);
        if (v > peaks[bucket]!) peaks[bucket] = v;
      }
    }
  }
  const ms = durationMs ?? Math.round(endSec * 1000);
  if (ms <= 0 || peaks.length === 0) return null;
  return { version: 1, bucketsPerSecond: 100, durationMs: ms, peaks: Array.from(peaks, (p) => Math.min(255, Math.round(p * 255))) };
}

/** The part of an audio element the slice reads. */
export interface ClipSpan {
  startTime: number;
  trimStart: number;
  retime?: { rate: number } | undefined;
}

/**
 * The peak (0..1) of every bar over the clip's visible span: `pxStart`..`pxEnd` are px from the clip's left edge, `ticksPerPx` the zoom.
 * Source time is `trimStart + (t − startTime) × rate` (`sourceAt`). A bar past the end of the summary is 0.
 */
export function bucketsForClip(summary: EditorWaveform, element: ClipSpan, pxStart: number, pxEnd: number, barCount: number, ticksPerPx: number): number[] {
  const bars = Math.max(0, Math.floor(barCount));
  const perTick = BUCKETS_PER_SECOND / TICKS_PER_SECOND;
  const rate = rateOf(element);
  const span = pxEnd - pxStart;
  return Array.from({ length: bars }, (_, b) => {
    const from = (element.trimStart + (pxStart + (b / bars) * span) * ticksPerPx * rate) * perTick;
    const to = (element.trimStart + (pxStart + ((b + 1) / bars) * span) * ticksPerPx * rate) * perTick;
    const first = Math.max(0, Math.floor(from));
    const last = Math.min(summary.peaks.length, Math.max(first + 1, Math.ceil(to)));
    let peak = 0;
    for (let i = first; i < last; i++) peak = Math.max(peak, summary.peaks[i]!);
    return peak / 255;
  });
}
