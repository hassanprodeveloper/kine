// Export audio (E4-T03c, E5-T02b, A-E5-3): every audible element (`audio/mix.ts`, the same rule as the preview), samples x gain summed, then clamped; as s16le 48 kHz stereo, one window at a time.
// Spans with no audio are silence. `write` is awaited per window (backpressure).
import { RENDER_CHANNELS, RENDER_SAMPLE_RATE, type RenderTarget } from '@kine/schema';
import { TICKS_PER_SECOND, type EditorProject } from '@kine/schema';
import type { AudioChunk, ClipSource } from '../playback/decoder';
import { audioSpans } from '../audio/mix';
import { stretchPcm } from '../audio/stretch';
import { audioWindows } from './frames';

/** One chunk as 48 kHz stereo planar floats, played at `rate` (one resample step: sample rate, channels and speed together). */
export type Resample = (chunk: AudioChunk, rate: number) => Promise<[Float32Array, Float32Array]>;

export const sampleAt = (ticks: number): number => Math.round((ticks * RENDER_SAMPLE_RATE) / TICKS_PER_SECOND);

/** Default: an `OfflineAudioContext` per chunk converts any rate and channel count to 48 kHz stereo. */
export const offlineResample: Resample = async ({ buffer }, rate) => {
  const length = Math.max(1, Math.round((buffer.duration / rate) * RENDER_SAMPLE_RATE));
  const ctx = new OfflineAudioContext(RENDER_CHANNELS, length, RENDER_SAMPLE_RATE);
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = rate;
  node.connect(ctx.destination);
  node.start();
  const out = await ctx.startRendering();
  return [out.getChannelData(0).slice(), out.getChannelData(1).slice()];
};

export async function renderAudio(
  project: EditorProject,
  target: RenderTarget,
  source: (assetId: string) => Promise<ClipSource>,
  write: (pcm: ArrayBuffer) => Promise<void>,
  signal: AbortSignal,
  resample: Resample = offlineResample,
): Promise<void> {
  const durationTicks = Math.round((target.durationFrames * TICKS_PER_SECOND) / target.fps);
  for (const [wFrom, wTo] of audioWindows(durationTicks)) {
    signal.throwIfAborted();
    const base = sampleAt(wFrom);
    const n = sampleAt(wTo) - base;
    const left = new Float32Array(n);
    const right = new Float32Array(n);
    for (const span of audioSpans(project, wFrom, wTo)) {
      const src = await source(span.assetId);
      const srcFrom = span.sourceFrom / TICKS_PER_SECOND;
      const chunks = src.audio(srcFrom, srcFrom + ((span.timelineTo - span.timelineFrom) * span.rate) / TICKS_PER_SECOND);
      if (chunks === null) continue;
      const lo = sampleAt(span.timelineFrom) - base;
      const hi = sampleAt(span.timelineTo) - base;
      for await (const chunk of chunks) {
        signal.throwIfAborted();
        // Keep pitch (E5-T04c): convert at rate 1, then time-stretch to the span's rate, per chunk.
        const [l, r] = span.keepPitch ? stretchPcm(await resample(chunk, 1), RENDER_SAMPLE_RATE, span.rate) : await resample(chunk, span.rate);
        const start = lo + Math.round(((chunk.timestamp - srcFrom) / span.rate) * RENDER_SAMPLE_RATE);
        for (let j = Math.max(0, lo - start); j < l.length; j++) {
          const at = start + j;
          if (at >= hi) break;
          left[at]! += l[j]! * span.gain;
          right[at]! += r[j]! * span.gain;
        }
      }
    }
    const pcm = new Int16Array(n * RENDER_CHANNELS);
    for (let j = 0; j < n; j++) {
      pcm[2 * j] = Math.round(Math.max(-1, Math.min(1, left[j]!)) * 32767);
      pcm[2 * j + 1] = Math.round(Math.max(-1, Math.min(1, right[j]!)) * 32767);
    }
    await write(pcm.buffer);
  }
}
