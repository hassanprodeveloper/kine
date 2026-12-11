// Desktop vitest, node/jsdom: no OffscreenCanvas or OfflineAudioContext here, so a fake canvas/2D context (one flat colour per canvas) and a fake `resample` stand in.
import { emptyEditorProject, RENDER_MAX_IN_FLIGHT, type EditorElement, type EditorProject, type ExportRenderApi, type RenderTarget } from '@kine/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AudioChunk, ClipSource, DecodedFrame } from '../playback/decoder';
import { drawFrame } from '../render/draw';
import { buildRenderScene } from '../render/scene';
import { runEditorRender } from './run-render';
import { renderVideo } from './video';
import { buildCaptionElement, referenceStage } from '../captions/build';

const F = 5000;
const FPS = 24;
const clip = (id: string, startTime: number, duration: number, trimStart = 0, muted = false): EditorElement => ({
  id, name: id, type: 'video', assetId: `a-${id}`, startTime, duration, trimStart, trimEnd: 0, hidden: false, origin: 'auto', muted, source: null,
});
const colour = (asset: string, frame: number): number => ((asset.charCodeAt(asset.length - 1) * 7 + frame * 3) % 250) + 1;

/** Fixtures film shape: three back-to-back-ish trimmed clips plus a 10-frame gap. 82 frames. */
function film(mutedMiddle = false): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [clip('1', 0, 24 * F, 3 * F), clip('2', 24 * F, 24 * F, 10 * F, mutedMiddle), clip('3', 58 * F, 24 * F, 5 * F)];
  return p;
}
const target = (durationFrames: number): RenderTarget => ({ width: 2, height: 2, fps: FPS, durationFrames, sampleRate: 48000, channels: 2 });

interface Fakes {
  api: ExportRenderApi;
  calls: string[];
  frames: number[];
  pcm: ArrayBuffer[];
  live: { now: number; max: number };
  closed: { opened: number; closed: number };
  createCanvas: never;
  frameAt: (a: string, s: number) => Promise<DecodedFrame | null>;
}
function fakes(t: RenderTarget, over: Partial<ExportRenderApi> = {}): Fakes {
  const calls: string[] = [];
  const frames: number[] = [];
  const pcm: ArrayBuffer[] = [];
  const live = { now: 0, max: 0 };
  const closed = { opened: 0, closed: 0 };
  const api: ExportRenderApi = {
    open: async () => (calls.push('open'), t),
    writeAudio: async ({ pcm: b }) => (calls.push('audio'), void pcm.push(b), undefined),
    startVideo: async () => void calls.push('startVideo'),
    writeFrame: async ({ rgba }) => {
      calls.push('frame');
      frames.push(new Uint8Array(rgba)[0]!);
      await new Promise((r) => setTimeout(r, 0));
      live.now -= 1;
    },
    finish: async () => void calls.push('finish'),
    abort: async () => void calls.push('abort'),
    ...over,
  };
  const frameAt = async (asset: string, s: number): Promise<DecodedFrame | null> => {
    closed.opened += 1;
    const c = colour(asset, Math.round(s * FPS));
    return { width: 2, height: 2, draw: (ctx) => ((ctx as unknown as { paint: number | null }).paint = c), close: () => void (closed.closed += 1) };
  };
  const wrapped: ExportRenderApi = { ...api, writeFrame: api.writeFrame };
  return { api: wrapped, calls, frames, pcm, live, closed, createCanvas: undefined as never, frameAt };
}
function fakeCanvas(live: { now: number; max: number }): (w: number, h: number) => OffscreenCanvas {
  return (w, h) => {
    const ctx = {
      paint: null as number | null,
      clearRect() { this.paint = null; },
      save() {}, restore() {}, setTransform() {}, drawImage() {}, globalAlpha: 1,
      fillRect() { if (this.paint === null) this.paint = 0; },
      getImageData: () => {
        const data = new Uint8ClampedArray(w * h * 4).fill(ctx.paint ?? 0);
        live.now += 1;
        live.max = Math.max(live.max, live.now);
        return { data };
      },
    };
    return { width: w, height: h, getContext: () => ctx } as unknown as OffscreenCanvas;
  };
}
const noAudio = async (): Promise<ClipSource> => ({ frame: async () => null, audio: () => null, dispose() {} });
const run = (f: Fakes, project: EditorProject, signal = new AbortController().signal, source: (id: string) => Promise<ClipSource> = noAudio, extra = {}) =>
  runEditorRender({ api: f.api, projectId: 'p', exportId: 'x', project, signal, frameAt: f.frameAt, source, createCanvas: fakeCanvas(f.live), resample: async (c) => { const n = Math.round(c.duration * 48000); const v = (c.buffer as unknown as { v: number }).v; return [new Float32Array(n).fill(v), new Float32Array(n).fill(v)]; }, ...extra });

describe('runEditorRender', () => {
  it('is frame-accurate: source frame at trimStart + (t - startTime), black in the gap, durationFrames frames', async () => {
    const f = fakes(target(82));
    expect(await run(f, film())).toBe('done');
    expect(f.frames).toHaveLength(82);
    const expected = Array.from({ length: 82 }, (_, i) => {
      if (i < 24) return colour('a-1', 3 + i);
      if (i < 48) return colour('a-2', 10 + (i - 24));
      if (i < 58) return 0;
      return colour('a-3', 5 + (i - 58));
    });
    expect(f.frames).toEqual(expected);
  });

  it('keeps memory flat on 10 000 frames and closes every decoded frame', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [clip('1', 0, 10000 * F)];
    const f = fakes(target(10000));
    expect(await run(f, p)).toBe('done');
    expect(f.frames).toHaveLength(10000);
    expect(f.live.max).toBeLessThanOrEqual(RENDER_MAX_IN_FLIGHT);
    expect(f.closed.opened).toBe(10000);
    expect(f.closed.closed).toBe(10000);
  }, 60000);

  it('writes samples × 2 channels × 2 bytes of audio, zeros under a muted clip', async () => {
    const f = fakes(target(82));
    const src = async (): Promise<ClipSource> => ({
      frame: async () => null,
      dispose() {},
      audio: (from, to) => ({
        async *[Symbol.asyncIterator]() {
          yield { buffer: { v: 0.5, duration: to - from } as unknown as AudioBuffer, timestamp: from, duration: to - from } satisfies AudioChunk;
        },
      }),
    });
    await run(f, film(true), undefined, src);
    const all = new Int16Array(f.pcm.reduce((n, b) => n + b.byteLength, 0) / 2);
    let o = 0;
    for (const b of f.pcm) { all.set(new Int16Array(b), o); o += b.byteLength / 2; }
    expect(all.length * 2).toBe((82 / 24) * 48000 * 2 * 2);
    const at = (frame: number) => all[Math.round((frame / 24) * 48000) * 2 + 2]!;
    expect(at(10)).not.toBe(0); // clip 1
    expect(at(30)).toBe(0); // muted clip 2
    expect(at(52)).toBe(0); // gap
    expect(at(70)).not.toBe(0); // clip 3
  });

  it('orders open, audio…, startVideo, frames…, finish', async () => {
    const f = fakes(target(30));
    await run(f, film());
    const c = f.calls;
    expect(c[0]).toBe('open');
    expect(c.indexOf('startVideo')).toBe(c.lastIndexOf('audio') + 1);
    expect(c.at(-1)).toBe('finish');
    expect(c.slice(c.indexOf('startVideo') + 1, -1).every((x) => x === 'frame')).toBe(true);
  });

  it('aborts once and never finishes when the signal fires mid-video', async () => {
    const ac = new AbortController();
    const f = fakes(target(82), { writeFrame: async () => { f.calls.push('frame'); if (f.calls.filter((x) => x === 'frame').length === 5) ac.abort(); } });
    expect(await run(f, film(), ac.signal)).toBe('cancelled');
    expect(f.calls.filter((x) => x === 'abort')).toHaveLength(1);
    expect(f.calls).not.toContain('finish');
  });

  it('ends cancelled without a second abort when main already cancelled', async () => {
    const f = fakes(target(82), { writeFrame: async () => { throw new Error('export cancelled'); } });
    expect(await run(f, film())).toBe('cancelled');
    expect(f.calls).not.toContain('abort');
    expect(f.calls).not.toContain('finish');
  });

  it('aborts and rethrows any other error', async () => {
    const f = fakes(target(82), { writeFrame: async () => { throw new Error('boom'); } });
    await expect(run(f, film())).rejects.toThrow('boom');
    expect(f.calls.filter((x) => x === 'abort')).toHaveLength(1);
  });
});

describe('export and preview share drawFrame', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('records the same draw log for export frame i as the preview path at the same time and scale', async () => {
    const p = film();
    p.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: [{ id: 'img', name: 'img', type: 'image', assetId: 'pic', startTime: 0, duration: 24 * F, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', opacity: 0.5, transform: { x: 30, y: -20, scaleX: 1, scaleY: 1, rotate: 15 } }] }];
    const t = target(5);
    const bitmap = { width: 4, height: 4 };
    const frameAt = Object.assign(async (a: string) => ({ width: 2, height: 2, draw: (c: unknown) => (c as { log: string[] }).log.push(`frame ${a}`), close() {} }) as DecodedFrame, { image: async () => bitmap });
    const mk = (log: string[]) => ({ log, clearRect: (...a: number[]) => log.push(`clear ${a}`), save: () => log.push('save'), restore: () => log.push('restore'), setTransform: (...a: number[]) => log.push(`T ${a.map((n) => n.toFixed(3))}`), drawImage: () => log.push('image'), set globalAlpha(v: number) { log.push(`alpha ${v}`); }, fillRect() {}, fillStyle: '', globalCompositeOperation: '', getImageData: () => ({ data: new Uint8ClampedArray(2 * 2 * 4) }) });
    const exportLog: string[] = [];
    await renderVideo(p, t, frameAt as never, async () => {}, new AbortController().signal, undefined, (w, h) => ({ width: w, height: h, getContext: () => mk(exportLog) }) as unknown as OffscreenCanvas);
    const previewLog: string[] = [];
    const scene = buildRenderScene(p);
    for (let i = 0; i < 5; i++) await drawFrame(mk(previewLog) as unknown as CanvasRenderingContext2D, scene, i * F, { width: 2, height: 2 }, { frame: async (a) => frameAt(a), image: async () => bitmap });
    expect(exportLog.length).toBeGreaterThan(5);
    expect(exportLog).toEqual(previewLog);
  });

  it('records the same log with element effects and a blur background (canvas path)', async () => {
    const p = film();
    p.background = { type: 'blur', intensity: 35 };
    p.tracks.main.elements[0] = { ...p.tracks.main.elements[0]!, effects: [{ id: 'f', type: 'blur', params: { intensity: 15 }, enabled: true }] } as EditorElement;
    p.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: [{ id: 'fx', name: 'fx', type: 'effect', effectType: 'blur', params: { intensity: 50 }, startTime: 0, duration: 24 * F, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' }] }];
    // No OffscreenCanvas in node: effect layers come from a fake one that records into the log of the context under test.
    let sink: string[] = [];
    const mk = (log: string[], name: string) => ({ canvas: { name }, log, clearRect: (...a: number[]) => log.push(`${name} clear ${a}`), save: () => log.push(`${name} save`), restore: () => log.push(`${name} restore`), setTransform: (...a: number[]) => log.push(`${name} T ${a.map((n) => n.toFixed(3))}`), drawImage: (s: { name?: string }) => log.push(`${name} image ${s.name ?? '?'}`), set globalAlpha(v: number) { log.push(`${name} alpha ${v}`); }, set filter(v: string) { log.push(`${name} filter ${v}`); }, fillRect() {}, fillStyle: '', globalCompositeOperation: '', getImageData: () => ({ data: new Uint8ClampedArray(2 * 2 * 4) }) });
    vi.stubGlobal('OffscreenCanvas', class { name = 'layer'; getContext() { return mk(sink, 'layer'); } });
    const frameAt = Object.assign(async (a: string) => ({ width: 2, height: 2, draw: (c: unknown) => (c as { log: string[] }).log.push(`frame ${a}`), close() {} }) as DecodedFrame, { image: async () => ({ width: 4, height: 4 }) });
    const exportLog: string[] = [];
    sink = exportLog;
    await renderVideo(p, target(5), frameAt as never, async () => {}, new AbortController().signal, undefined, (w, h) => ({ width: w, height: h, getContext: () => mk(exportLog, 'main') }) as unknown as OffscreenCanvas);
    const previewLog: string[] = [];
    sink = previewLog;
    const scene = buildRenderScene(p);
    for (let i = 0; i < 5; i++) await drawFrame(mk(previewLog, 'main') as unknown as CanvasRenderingContext2D, scene, i * F, { width: 2, height: 2 }, { frame: async (a) => frameAt(a), image: async () => ({ width: 4, height: 4 }) });
    expect(exportLog.some((l) => l.startsWith('main filter blur('))).toBe(true);
    expect(exportLog.some((l) => l.startsWith('layer '))).toBe(true);
    expect(exportLog).toEqual(previewLog);
  });
});

describe('captions are burned into the export (E8-T02b, row headline "export shows captions")', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** A context that logs every call and property write; measureText is 10 px per character. */
  const mk = (log: string[]) => {
    const fmt = (a: unknown[]) => a.map((v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : typeof v === 'object' ? '[obj]' : String(v))).join(',');
    const t: Record<string, unknown> = {};
    return new Proxy(t, {
      get(o, key: string) {
        if (key in o) return o[key];
        if (key === 'measureText') return (s: string) => ({ width: s.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
        if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(2 * 2 * 4) });
        return (...a: unknown[]) => void log.push(`${key}(${fmt(a)})`);
      },
      set(o, key: string, v) {
        o[key] = v;
        log.push(`${key}=${fmt([v])}`);
        return true;
      },
      has: (o, key: string) => key !== 'letterSpacing' && key in o,
    }) as unknown as CanvasRenderingContext2D;
  };
  const frames = (log: string[]): string[][] => {
    const out: string[][] = [];
    for (const l of log) {
      if (l.startsWith('clearRect(')) out.push([]);
      out[out.length - 1]?.push(l);
    }
    return out;
  };

  it('draws "Hello there" for an export frame at 1.0 s and not at 2.0 s, the same log as the preview path', async () => {
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return mk([]); } });
    const p = emptyEditorProject();
    const el = buildCaptionElement({ n: 1, cue: { text: 'Hello there', startTime: 0.5, duration: 1 }, stage: referenceStage(16 / 9), fps: FPS });
    p.tracks.overlay = [{ id: 'o', name: 'Captions', muted: false, hidden: false, elements: [el] }];
    const stage = { width: 2, height: 2 };
    const exportLog: string[] = [];
    const frameAt = Object.assign(async () => null as never, { image: async () => ({ width: 1, height: 1 }) });
    await renderVideo(p, target(50), frameAt as never, async () => {}, new AbortController().signal, undefined, (w, h) => ({ width: w, height: h, getContext: () => mk(exportLog) }) as unknown as OffscreenCanvas);
    const exported = frames(exportLog);
    expect(exported[24]!.some((l) => l.startsWith('fillText(Hello there'))).toBe(true);
    expect(exported[48]!.some((l) => l.startsWith('fillText('))).toBe(false);
    const previewLog: string[] = [];
    await drawFrame(mk(previewLog), buildRenderScene(p), 24 * F, stage, { frame: async () => null as never, image: async () => ({ width: 1, height: 1 }) as never });
    // Export then lays the opaque black backing under the frame (video has no alpha); everything drawFrame draws is the same.
    expect(exported[24]!.slice(0, previewLog.length)).toEqual(previewLog);
    expect(exported[24]!.slice(previewLog.length)).toEqual(['globalCompositeOperation=destination-over', 'fillStyle=black', 'fillRect(0,0,2,2)', 'globalCompositeOperation=source-over']);
  });
});
