// Export audio (E4-T03c, A-E4-5): the audio of the element the preview draws (topmost visible video, A-E3-13, `playback/resolve.ts`), unmuted, as s16le 48 kHz stereo, one window at a time.
// Spans with no audio are silence. `write` is awaited per window (backpressure).
import { RENDER_CHANNELS, RENDER_SAMPLE_RATE, type RenderTarget } from '@kine/schema';
import { TICKS_PER_SECOND, type EditorProject } from '@kine/schema';
import type { AudioChunk, ClipSource } from '../playback/decoder';
import { clipAt } from '../playback/resolve';
import { audioWindows } from './frames';

/** One chunk as 48 kHz stereo planar floats. */
export type Resample = (chunk: AudioChunk) => Promise<[Float32Array, Float32Array]>;

export const sampleAt = (ticks: number): number => Math.round((ticks * RENDER_SAMPLE_RATE) / TICKS_PER_SECOND);

/** Default: an `OfflineAudioContext` per chunk converts any rate and channel count to 48 kHz stereo. */
export const offlineResample: Resample = async ({ buffer }) => {
  const length = Math.max(1, Math.round(buffer.duration * RENDER_SAMPLE_RATE));
  const ctx = new OfflineAudioContext(RENDER_CHANNELS, length, RENDER_SAMPLE_RATE);
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.connect(ctx.destination);
  node.start();
  const out = await ctx.startRendering();
  return [out.getChannelData(0).slice(), out.getChannelData(1).slice()];
};

function boundaries(project: EditorProject, from: number, to: number): number[] {
  const set = new Set<number>([from, to]);
  for (const e of project.tracks.main.elements) {
    for (const t of [e.startTime, e.startTime + e.duration]) if (t > from && t < to) set.add(t);
  }
  return [...set].sort((a, b) => a - b);
}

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
    const bounds = boundaries(project, wFrom, wTo);
    for (let k = 0; k + 1 < bounds.length; k++) {
      const a = bounds[k]!;
      const b = bounds[k + 1]!;
      const hit = clipAt(project, a);
      if (hit === null || hit.element.type !== 'video' || hit.element.muted || project.tracks.main.muted) continue;
      const src = await source(hit.element.assetId);
      const srcFrom = hit.sourceTime / TICKS_PER_SECOND;
      const chunks = src.audio(srcFrom, srcFrom + (b - a) / TICKS_PER_SECOND);
      if (chunks === null) continue;
      const lo = sampleAt(a) - base;
      const hi = sampleAt(b) - base;
      for await (const chunk of chunks) {
        signal.throwIfAborted();
        const [l, r] = await resample(chunk);
        const start = lo + Math.round((chunk.timestamp - srcFrom) * RENDER_SAMPLE_RATE);
        for (let j = Math.max(0, lo - start); j < l.length; j++) {
          const at = start + j;
          if (at >= hi) break;
          left[at] = l[j]!;
          right[at] = r[j]!;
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
