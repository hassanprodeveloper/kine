import { emptyEditorProject, type EditorElement, type EditorProject, type RenderTarget } from '@kine/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderVideo } from '../export/video';
import { hexColor, WHITE } from './graphics/params';
import { buildDefaultMask } from '../masks';
import type { DecodedFrame } from '../playback/decoder';
import { drawFrame, type LayerCanvas, type RenderSources } from './draw';
import { buildRenderScene } from './scene';

const F = 5000;
const RED = hexColor(0xff0000);
const base = { trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const };
/** Colours are logged by name so the goldens hold no hex literals. */
const named = (l: string) => l.split(WHITE).join('<white>').split(RED).join('<red>');
const r = (v: unknown) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000 + 0) : String(v));
/** A context that logs every call and write as `<name> <op> <args>`; images log the name of their source. */
function recorder(name: string, sink: string[], canvas: unknown = { name }) {
  const log = { push: (l: string) => sink.push(named(l)) };
  return new Proxy({ canvas } as Record<string, unknown>, {
    get(t, key: string) {
      if (key in t) return t[key];
      if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(2 * 2 * 4) });
      if (key === 'drawImage') return (s: { name?: string }, ...a: number[]) => log.push(`${name} drawImage ${s.name ?? '?'} ${a.map(r).join(' ')}`.trim());
      return (...a: unknown[]) => log.push(`${name} ${key} ${a.map(r).join(' ')}`.trim());
    },
    set(_t, key: string, v: unknown) {
      log.push(`${name} ${key}=${r(v)}`);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
const stage = { width: 1280, height: 720 };
const frameSrc: RenderSources = {
  frame: async (assetId) => {
    const f: DecodedFrame & { name: string } = { name: assetId, width: 1920, height: 1080, draw: (c, ...a) => (c as unknown as { drawImage(s: unknown, ...n: number[]): void }).drawImage(f, ...a), close() {} };
    return f;
  },
  image: async () => null,
};
const withMask = (type: 'rectangle' | 'ellipse', params: Record<string, unknown>) => {
  const m = buildDefaultMask(type, 'mask-1');
  return [{ ...m, params: { ...m.params, ...params } }];
};
function setup() {
  const log: string[] = [];
  let n = 0;
  const createLayer = (w: number, h: number): LayerCanvas => {
    const name = `L${++n}`;
    const lc = recorder(name, log, { name });
    return { width: w, height: h, name, getContext: () => lc } as unknown as LayerCanvas;
  };
  return { log, createLayer, ctx: recorder('main', log) };
}
const project = (): EditorProject => {
  const p = emptyEditorProject();
  p.tracks.main.elements = [
    { ...base, id: 'm', name: 'm', type: 'video', assetId: 'a-m', startTime: 0, duration: 10 * F, muted: false, source: null, masks: withMask('rectangle', { feather: 20, strokeWidth: 4, strokeAlign: 'inside', strokeColor: RED }) } as EditorElement,
  ];
  return p;
};

describe('masks on the canvas path', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('a rectangle-masked main clip (feather 20, stroke 4 inside): layer, mask, blurred destination-in, stroke on top', async () => {
    const { ctx, log, createLayer } = setup();
    const out = await drawFrame(ctx, buildRenderScene(project()), 0, stage, frameSrc, { createLayer });
    expect(out.drawn).toEqual(['m']);
    expect(log).toMatchInlineSnapshot(`
      [
        "main clearRect 0 0 1280 720",
        "L1 setTransform 1 0 0 1 0 0",
        "L1 clearRect 0 0 1280 720",
        "L1 save",
        "L1 setTransform 1 0 0 1 640 360",
        "L1 globalAlpha=1",
        "L1 drawImage a-m -640 -360 1280 720",
        "L1 restore",
        "L2 setTransform 1 0 0 1 0 0",
        "L2 clearRect 0 0 1280 720",
        "L2 save",
        "L2 setTransform 1 0 0 1 640 360",
        "L2 translate -640 -360",
        "L2 beginPath",
        "L2 moveTo 256 144",
        "L2 lineTo 1024 144",
        "L2 lineTo 1024 576",
        "L2 lineTo 256 576",
        "L2 closePath",
        "L2 fillStyle=<white>",
        "L2 fill",
        "L2 restore",
        "L1 save",
        "L1 setTransform 1 0 0 1 0 0",
        "L1 globalAlpha=1",
        "L1 globalCompositeOperation=destination-in",
        "L1 filter=blur(6.667px)",
        "L1 drawImage L2 0 0",
        "L1 restore",
        "main save",
        "main setTransform 1 0 0 1 0 0",
        "main globalAlpha=1",
        "main filter=none",
        "main drawImage L1 0 0",
        "main filter=none",
        "main restore",
        "L3 setTransform 1 0 0 1 0 0",
        "L3 clearRect 0 0 1280 720",
        "L3 save",
        "L3 setTransform 1 0 0 1 640 360",
        "L3 translate -640 -360",
        "L3 beginPath",
        "L3 moveTo 257.333 145.333",
        "L3 lineTo 1022.667 145.333",
        "L3 lineTo 1022.667 574.667",
        "L3 lineTo 257.333 574.667",
        "L3 closePath",
        "L3 strokeStyle=<red>",
        "L3 lineWidth=2.667",
        "L3 stroke",
        "L3 restore",
        "main save",
        "main setTransform 1 0 0 1 0 0",
        "main globalAlpha=1",
        "main filter=none",
        "main drawImage L3 0 0",
        "main filter=none",
        "main restore",
      ]
    `);
  });
  it('an inverted ellipse on a graphic flips the composite to destination-out; feather 0 sets no filter', async () => {
    vi.stubGlobal('OffscreenCanvas', class { name = 'src'; getContext() { return recorder('src', []); } });
    vi.stubGlobal('Path2D', class { constructor() { return new Proxy(this, { get: (t, k) => (k in t ? Reflect.get(t, k) : () => undefined) }); } });
    const p = emptyEditorProject();
    p.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: [{ ...base, id: 'g', name: 'g', type: 'graphic', startTime: 0, duration: 10 * F, definitionId: 'star', params: {}, masks: withMask('ellipse', { inverted: true }) } as EditorElement] }];
    const { ctx, log, createLayer } = setup();
    await drawFrame(ctx, buildRenderScene(p), 0, stage, frameSrc, { createLayer });
    expect(log).toMatchInlineSnapshot(`
      [
        "main clearRect 0 0 1280 720",
        "L1 setTransform 1 0 0 1 0 0",
        "L1 clearRect 0 0 1280 720",
        "L1 save",
        "L1 setTransform 1 0 0 1 640 360",
        "L1 globalAlpha=1",
        "L1 drawImage src -170.667 -170.667 341.333 341.333",
        "L1 restore",
        "L2 setTransform 1 0 0 1 0 0",
        "L2 clearRect 0 0 1280 720",
        "L2 save",
        "L2 setTransform 1 0 0 1 640 360",
        "L2 translate -170.667 -170.667",
        "L2 beginPath",
        "L2 ellipse 170.667 170.667 102.4 102.4 0 0 6.283",
        "L2 fillStyle=<white>",
        "L2 fill",
        "L2 restore",
        "L1 save",
        "L1 setTransform 1 0 0 1 0 0",
        "L1 globalAlpha=1",
        "L1 globalCompositeOperation=destination-out",
        "L1 drawImage L2 0 0",
        "L1 restore",
        "main save",
        "main setTransform 1 0 0 1 0 0",
        "main globalAlpha=1",
        "main filter=none",
        "main drawImage L1 0 0",
        "main filter=none",
        "main restore",
      ]
    `);
    expect(log.some((l) => l.includes('filter=blur'))).toBe(false);
    expect(log).toContain('L1 globalCompositeOperation=destination-out');
  });
  it('an inactive mask (open freeform) draws the element whole', async () => {
    const p = project();
    (p.tracks.main.elements[0] as { masks?: unknown }).masks = [buildDefaultMask('freeform', 'f')];
    const { ctx, log, createLayer } = setup();
    await drawFrame(ctx, buildRenderScene(p), 0, stage, frameSrc, { createLayer });
    expect(log.map((l) => l.split(' ')[1])).toEqual(['clearRect', 'save', 'setTransform', 'globalAlpha=1', 'drawImage', 'restore']);
  });
});

describe('preview and export share drawFrame with masks', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('records the same log for export frames and the preview path', async () => {
    const p = project();
    const t: RenderTarget = { width: 2, height: 2, fps: 24, durationFrames: 3, sampleRate: 48000, channels: 2 };
    const frameAt = Object.assign(async (a: string) => ({ width: 2, height: 2, draw: (c: unknown) => (c as { drawImage(s: unknown): void }).drawImage({ name: a }), close() {} }) as DecodedFrame, { image: async () => ({ width: 4, height: 4 }) });
    let sink: string[] = [];
    vi.stubGlobal('OffscreenCanvas', class { name = 'layer'; getContext() { return recorder('layer', sink); } });
    const exportLog: string[] = [];
    sink = exportLog;
    await renderVideo(p, t, frameAt as never, async () => {}, new AbortController().signal, undefined, (w, h) => ({ width: w, height: h, getContext: () => recorder('main', exportLog) }) as unknown as OffscreenCanvas);
    const previewLog: string[] = [];
    sink = previewLog;
    const scene = buildRenderScene(p);
    for (let i = 0; i < 3; i++) await drawFrame(recorder('main', previewLog), scene, i * F, { width: 2, height: 2 }, { frame: async (a) => frameAt(a), image: async () => ({ width: 4, height: 4 }) });
    expect(exportLog.some((l) => l.includes('destination-in'))).toBe(true);
    // The export fills black under each frame (E4-T03c); the preview does not.
    const blackFill = /destination-over|fillStyle=black|fillRect 0 0 2 2|globalCompositeOperation=source-over/;
    expect(exportLog.filter((l) => !blackFill.test(l))).toEqual(previewLog);
  });
});
