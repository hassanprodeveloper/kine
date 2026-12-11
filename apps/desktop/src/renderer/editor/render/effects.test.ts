import { emptyEditorProject, type EditorElement } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { DecodedFrame } from '../playback/decoder';
import { drawFrame, type LayerCanvas, type RenderSources } from './draw';
import { buildRenderScene } from './scene';

const F = 5000;
const PROJECT_COLOUR = `#${'112233'}`; // a data value, not a theme colour
const base = { trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const };
const fx = (id: string, intensity: number, enabled = true) => ({ id, type: 'blur' as const, params: { intensity }, enabled });
const video = (id: string, extra: Partial<EditorElement> = {}): EditorElement =>
  ({ ...base, id, name: id, type: 'video', assetId: `a-${id}`, startTime: 0, duration: 10 * F, muted: false, source: null, ...extra }) as EditorElement;
const image = (id: string, extra: Partial<EditorElement> = {}): EditorElement =>
  ({ ...base, id, name: id, type: 'image', assetId: `a-${id}`, startTime: 0, duration: 10 * F, ...extra }) as EditorElement;
const effectEl = (id: string, intensity: number): EditorElement =>
  ({ ...base, id, name: id, type: 'effect', effectType: 'blur', params: { intensity }, startTime: 0, duration: 10 * F }) as EditorElement;
const track = (id: string, elements: EditorElement[]) => ({ id, name: id, muted: false, hidden: false, elements });

const r = (v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0 : v);
/** A recording 2D context; every call is one log entry tagged with the canvas name. */
function fakeCtx(name: string, log: unknown[][], self: { canvas?: unknown } = {}) {
  let alpha = 1;
  let filter = 'none';
  const stack: Array<[number, string]> = [];
  const ctx = {
    canvas: self.canvas ?? { name },
    clearRect: (...a: number[]) => log.push([name, 'clearRect', ...a.map(r)]),
    save: () => (stack.push([alpha, filter]), log.push([name, 'save'])),
    restore: () => (([alpha, filter] = stack.pop() ?? [1, 'none']), log.push([name, 'restore'])),
    setTransform: (...a: number[]) => log.push([name, 'setTransform', ...a.map(r)]),
    fillRect: (...a: number[]) => log.push([name, 'fillRect', ...a.map(r)]),
    drawImage: (src: { name?: string }, ...a: number[]) => log.push([name, 'drawImage', src.name ?? '?', ...a.map(r)]),
    set fillStyle(v: string) {
      log.push([name, 'fillStyle', v]);
    },
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(v: number) {
      alpha = v;
      log.push([name, 'globalAlpha', v]);
    },
    get filter() {
      return filter;
    },
    set filter(v: string) {
      filter = v;
      log.push([name, 'filter', v]);
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}
function setup() {
  const log: unknown[][] = [];
  const main = { name: 'main' };
  const ctx = fakeCtx('main', log, { canvas: main });
  const made: string[] = [];
  const createLayer = (w: number, h: number): LayerCanvas => {
    const name = `L${made.length + 1}`;
    made.push(`${name} ${w}x${h}`);
    const lc = fakeCtx(name, log, { canvas: { name } });
    return { width: w, height: h, name, getContext: () => lc } as unknown as LayerCanvas;
  };
  return { log, ctx, createLayer: createLayer, made };
}
function sources(closed: string[] = [], decodes: string[] = []): RenderSources {
  return {
    frame: async (assetId) => {
      decodes.push(assetId);
      const f: DecodedFrame & { name: string } = {
        name: assetId,
        width: 1920,
        height: 1080,
        draw: (c, ...a) => (c as unknown as { drawImage(s: unknown, ...n: number[]): void }).drawImage(f, ...a),
        close: () => void closed.push(assetId),
      };
      return f;
    },
    image: async (assetId) => ({ name: assetId, width: 400, height: 400 }) as { width: number; height: number },
  };
}
const stage = { width: 1280, height: 720 };
const centre = ['setTransform', 1, 0, 0, 1, 640, 360];

describe('element effects', () => {
  it('(a) a main clip with blur 15 at 1280x720 draws into a layer, then filters onto the stage', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', { effects: [fx('f', 15)] })];
    const { ctx, log, createLayer } = setup();
    const closed: string[] = [];
    const decodes: string[] = [];
    await drawFrame(ctx, buildRenderScene(p), 0, stage, sources(closed, decodes), { createLayer });
    expect(log).toEqual([
      ['main', 'clearRect', 0, 0, 1280, 720],
      ['L1', 'setTransform', 1, 0, 0, 1, 0, 0],
      ['L1', 'clearRect', 0, 0, 1280, 720],
      ['L1', 'save'],
      ['L1', ...centre],
      ['L1', 'globalAlpha', 1],
      ['L1', 'drawImage', 'a-m', -640, -360, 1280, 720],
      ['L1', 'restore'],
      ['main', 'save'],
      ['main', 'setTransform', 1, 0, 0, 1, 0, 0],
      ['main', 'globalAlpha', 1],
      ['main', 'filter', 'blur(2px)'],
      ['main', 'drawImage', 'L1', 0, 0],
      ['main', 'filter', 'none'],
      ['main', 'restore'],
    ]);
    expect(decodes).toEqual(['a-m']);
    expect(closed).toEqual(['a-m']);
  });
  it('disabled effects draw straight onto the stage, no layer', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', { effects: [fx('f', 15, false)] })];
    const { ctx, made, createLayer } = setup();
    await drawFrame(ctx, buildRenderScene(p), 0, stage, sources(), { createLayer });
    expect(made).toEqual([]);
  });
});

describe('effect layer', () => {
  it('(b) blurs the composite of everything below it and not what is above', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m')];
    p.tracks.overlay = [track('o0', [image('top')]), track('o1', [effectEl('e', 50)]), track('o2', [image('low', { transform: { x: 0, y: 0, scaleX: 0.5, scaleY: 0.5, rotate: 0 } })])];
    const { ctx, log, createLayer } = setup();
    const out = await drawFrame(ctx, buildRenderScene(p), 0, stage, sources(), { createLayer });
    // overlay order bottom to top: o2 (low), o1 (effect), o0 (top)
    expect(out.drawn).toEqual(['m', 'low', 'e', 'top']);
    const names = log.filter((l) => l[1] === 'drawImage').map((l) => `${l[0]}:${l[2]}`);
    expect(names).toEqual(['main:a-m', 'main:a-low', 'L1:main', 'main:L1', 'main:a-top']);
    const i = log.findIndex((l) => l[0] === 'L1' && l[1] === 'drawImage');
    expect(log.slice(i - 2, i + 9)).toEqual([
      ['L1', 'setTransform', 1, 0, 0, 1, 0, 0],
      ['L1', 'clearRect', 0, 0, 1280, 720],
      ['L1', 'drawImage', 'main', 0, 0],
      ['main', 'clearRect', 0, 0, 1280, 720],
      ['main', 'save'],
      ['main', 'setTransform', 1, 0, 0, 1, 0, 0],
      ['main', 'globalAlpha', 1],
      ['main', 'filter', 'blur(6.667px)'],
      ['main', 'drawImage', 'L1', 0, 0],
      ['main', 'filter', 'none'],
      ['main', 'restore'],
    ]);
  });
  it('layer canvases are reused across frames of the same stage size', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', { effects: [fx('f', 15)] })];
    const { ctx, made, createLayer } = setup();
    const scene = buildRenderScene(p);
    await drawFrame(ctx, scene, 0, stage, sources(), { createLayer });
    await drawFrame(ctx, scene, F, stage, sources(), { createLayer });
    expect(made).toEqual(['L1 1280x720']);
    await drawFrame(ctx, scene, F, { width: 640, height: 360 }, sources(), { createLayer });
    expect(made).toEqual(['L1 1280x720', 'L2 640x360']);
  });
});

describe('background', () => {
  it('(c) blur background under a letterboxed clip: cover scale, sigma 4.667 at 720, one decode per frame', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [image('m')]; // 400x400: contained 720x720, covers 1280x1280
    p.background = { type: 'blur', intensity: 35 };
    const { ctx, log, createLayer } = setup();
    const out = await drawFrame(ctx, buildRenderScene(p), 0, stage, sources(), { createLayer });
    expect(out.drawn).toEqual(['m']);
    expect(log).toEqual([
      ['main', 'clearRect', 0, 0, 1280, 720],
      ['main', 'save'],
      ['main', 'setTransform', 1, 0, 0, 1, 0, 0],
      ['main', 'globalAlpha', 1],
      ['main', 'filter', 'blur(4.667px)'],
      ['main', 'drawImage', 'a-m', 0, -280, 1280, 1280],
      ['main', 'filter', 'none'],
      ['main', 'restore'],
      ['main', 'save'],
      ['main', ...centre],
      ['main', 'globalAlpha', 1],
      ['main', 'drawImage', 'a-m', -360, -360, 720, 720],
      ['main', 'restore'],
    ]);
  });
  it('a video background shares the element decode and closes once', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m')];
    p.background = { type: 'blur', intensity: 10 };
    const { ctx, createLayer } = setup();
    const closed: string[] = [];
    const decodes: string[] = [];
    await drawFrame(ctx, buildRenderScene(p), 0, stage, sources(closed, decodes), { createLayer });
    expect(decodes).toEqual(['a-m']);
    expect(closed).toEqual(['a-m']);
  });
  it('(d) colour background fills the stage under everything', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [image('m')];
    p.background = { type: 'color', color: PROJECT_COLOUR };
    const { ctx, log, createLayer } = setup();
    await drawFrame(ctx, buildRenderScene(p), 0, stage, sources(), { createLayer });
    expect(log.slice(0, 6)).toEqual([
      ['main', 'clearRect', 0, 0, 1280, 720],
      ['main', 'save'],
      ['main', 'fillStyle', PROJECT_COLOUR],
      ['main', 'fillRect', 0, 0, 1280, 720],
      ['main', 'restore'],
      ['main', 'save'],
    ]);
  });
  it('absent background draws as before', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [image('m')];
    const { ctx, log, createLayer } = setup();
    await drawFrame(ctx, buildRenderScene(p), 0, stage, sources(), { createLayer });
    expect(log.map((l) => l[1])).toEqual(['clearRect', 'save', 'setTransform', 'globalAlpha', 'drawImage', 'restore']);
  });
});
