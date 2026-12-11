import { describe, expect, it } from 'vitest';
import { emptyEditorProject, RENDER_SAMPLE_RATE, TICKS_PER_SECOND, type EditorElement, type EditorProject, type RenderTarget } from '@kine/schema';
import type { AudioChunk, ClipSource } from '../playback/decoder';
import { renderAudio, type Resample } from './audio';

const base = { name: '', startTime: 0, duration: TICKS_PER_SECOND, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const };
const vid = (id: string, assetId: string, o: object = {}): EditorElement =>
  ({ ...base, id, type: 'video', assetId, muted: false, source: null, ...o }) as EditorElement;
const target = { durationFrames: 24, fps: 24 } as RenderTarget;

function proj(main: EditorElement[], track: { muted?: boolean } = {}): EditorProject {
  const p = emptyEditorProject();
  return { ...p, tracks: { ...p.tracks, main: { ...p.tracks.main, ...track, elements: main } } };
}

/** Each asset is a constant sample value; a chunk covers the requested range. */
const values: Record<string, number> = { a: 0.4, b: 0.3, big: 0.9 };
const source = async (assetId: string): Promise<ClipSource> => ({
  frame: async () => null,
  dispose: () => undefined,
  audio(from, to) {
    const n = Math.round((to - from) * RENDER_SAMPLE_RATE);
    const buffer = { channels: [new Float32Array(n).fill(values[assetId]!)] } as unknown as AudioBuffer;
    const chunk: AudioChunk = { buffer, timestamp: from, duration: to - from };
    return (async function* () {
      yield chunk;
    })();
  },
});
const resample: Resample = async ({ buffer }) => {
  const ch = (buffer as unknown as { channels: Float32Array[] }).channels[0]!;
  return [ch, ch];
};

async function run(p: EditorProject): Promise<Int16Array[]> {
  const out: Int16Array[] = [];
  await renderAudio(p, target, source, async (pcm) => void out.push(new Int16Array(pcm)), new AbortController().signal, resample);
  return out;
}

describe('renderAudio mix', () => {
  it('sums two overlapping elements', async () => {
    const [w] = await run(proj([vid('1', 'a'), vid('2', 'b')]));
    expect(w![100]).toBe(Math.round(0.7 * 32767));
  });
  it('gain 0.5 halves', async () => {
    const [w] = await run(proj([vid('1', 'a', { volume: -6.0206 })]));
    expect(Math.abs(w![100]! - Math.round(0.2 * 32767))).toBeLessThanOrEqual(1);
  });
  it('clamps a sum above 1', async () => {
    const [w] = await run(proj([vid('1', 'big'), vid('2', 'big')]));
    expect(w![100]).toBe(32767);
  });
  it('rate 2: the chunk lands at its timeline position (identity resample)', async () => {
    const seen: number[] = [];
    const spy: Resample = async (c, rate) => { seen.push(rate); return resample(c, rate); };
    const out: Int16Array[] = [];
    await renderAudio(proj([vid('1', 'a', { duration: TICKS_PER_SECOND / 2, retime: { rate: 2 } })]), target, source, async (pcm) => void out.push(new Int16Array(pcm)), new AbortController().signal, spy);
    expect(seen).toEqual([2]);
    expect(out[0]![0]).toBe(Math.round(0.4 * 32767));
  });
  it('Keep pitch: the chunk is converted at rate 1 and stretched to the span length (E5-T04c)', async () => {
    const seen: number[] = [];
    const spy: Resample = async (c, rate) => { seen.push(rate); return resample(c, rate); };
    const out: Int16Array[] = [];
    await renderAudio(proj([vid('1', 'a', { duration: TICKS_PER_SECOND / 2, retime: { rate: 2, maintainPitch: true } })]), target, source, async (pcm) => void out.push(new Int16Array(pcm)), new AbortController().signal, spy);
    expect(seen).toEqual([1]);
    expect(out[0]!.some((v) => v !== 0)).toBe(true);
  });
  it('a muted track writes silence', async () => {
    const [w] = await run(proj([vid('1', 'a')], { muted: true }));
    expect(w!.every((s) => s === 0)).toBe(true);
  });
  it('keeps the window sizes', async () => {
    const out = await run(proj([vid('1', 'a')]));
    expect(out).toHaveLength(1);
    expect(out[0]).toHaveLength(RENDER_SAMPLE_RATE * 2);
  });
});
