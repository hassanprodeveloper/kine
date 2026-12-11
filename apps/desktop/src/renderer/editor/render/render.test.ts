import { emptyEditorProject, identityTransform, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { DecodedFrame } from '../playback/decoder';
import { drawFrame, type RenderSources } from './draw';
import { containRect, nodeMatrix, stageScale } from './geometry';
import { resolveFrame } from './resolve';
import { buildRenderScene, topDrawnAsset } from './scene';

const F = 5000; // ticks per frame at 24 fps
const base = { trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const };
const video = (id: string, startTime: number, duration: number, extra: Partial<EditorElement> = {}): EditorElement =>
  ({ ...base, id, name: id, type: 'video', assetId: `a-${id}`, startTime, duration, muted: false, source: null, ...extra }) as EditorElement;
const image = (id: string, startTime: number, duration: number, extra: Partial<EditorElement> = {}): EditorElement =>
  ({ ...base, id, name: id, type: 'image', assetId: `a-${id}`, startTime, duration, ...extra }) as EditorElement;
const track = (id: string, elements: EditorElement[], hidden = false) => ({ id, name: id, muted: false, hidden, elements });
const ids = (p: EditorProject, t: number) => resolveFrame(buildRenderScene(p), t).map((n) => n.params.elementId);

describe('scene order', () => {
  it('main under overlay 1 under overlay 0; within a track by start then id', () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', 0, 10 * F)];
    p.tracks.overlay = [track('o0', [image('o0b', 0, 10 * F), image('o0a', 0, 10 * F)]), track('o1', [image('o1', 0, 10 * F)])];
    expect(ids(p, 0)).toEqual(['m', 'o1', 'o0a', 'o0b']);
  });
  it('skips hidden tracks, hidden elements and placeholders', () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [
      video('m', 0, 10 * F),
      { ...base, id: 'ph', name: 'ph', type: 'placeholder', startTime: 10 * F, duration: 5 * F, shotId: 's', sceneId: 'c' } as EditorElement,
    ];
    p.tracks.overlay = [track('o0', [image('x', 0, 10 * F)], true), track('o1', [image('y', 0, 10 * F, { hidden: true }), image('z', 0, 10 * F)])];
    expect(ids(p, 0)).toEqual(['m', 'z']);
    expect(ids(p, 12 * F)).toEqual([]);
  });
  it('reads absent transform and opacity as identity and 1', () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', 0, F)];
    const [n] = resolveFrame(buildRenderScene(p), 0);
    expect(n!.params.transform).toEqual(identityTransform());
    expect(n!.params.opacity).toBe(1);
  });
});

describe('resolveFrame', () => {
  const p = emptyEditorProject();
  p.tracks.main.elements = [video('c1', 0, 48 * F), video('c2', 48 * F, 24 * F, { trimStart: 10 * F }), video('c3', 72 * F, 24 * F, { trimStart: 3 * F })];
  const at = (t: number) => resolveFrame(buildRenderScene(p), t).map((n) => [n.params.elementId, n.resolved?.localTime]);
  it('gives the boundary to the later clip with trims', () => {
    expect(at(0)).toEqual([['c1', 0]]);
    expect(at(47 * F)).toEqual([['c1', 47 * F]]);
    expect(at(48 * F)).toEqual([['c2', 10 * F]]);
    expect(at(50 * F)).toEqual([['c2', 12 * F]]);
    expect(at(72 * F)).toEqual([['c3', 3 * F]]);
  });
  it('rate 2 doubles the local time', () => {
    const q = emptyEditorProject();
    q.tracks.main.elements = [video('r', 0, 24 * F, { trimStart: 5 * F, retime: { rate: 2 } })];
    expect(resolveFrame(buildRenderScene(q), 4 * F).map((n) => n.resolved?.localTime)).toEqual([13 * F]);
  });
  it('gives the end to none', () => {
    expect(at(95 * F)).toEqual([['c3', 26 * F]]);
    expect(at(96 * F)).toEqual([]);
  });
});

describe('geometry', () => {
  it('stage scale is height over 1080', () => {
    expect(stageScale(540)).toBe(0.5);
    expect(stageScale(1080)).toBe(1);
  });
  it('contains like the current letterbox', () => {
    expect(containRect(1000, 1000, 1280, 720)).toEqual({ x: 280, y: 0, width: 720, height: 720 });
    expect(containRect(1920, 1080, 1280, 720)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  });
  it('identity is the stage centre', () => {
    expect(nodeMatrix(identityTransform(), { width: 1280, height: 720 })).toEqual({ a: 1, b: 0, c: -0, d: 1, e: 640, f: 360 });
  });
  it('x: 100 at stage height 540 moves 50 px', () => {
    expect(nodeMatrix({ ...identityTransform(), x: 100 }, { width: 960, height: 540 }).e).toBe(480 + 50);
  });
  it('rotate 90 and scaleX 2', () => {
    const m = nodeMatrix({ ...identityTransform(), rotate: 90, scaleX: 2 }, { width: 1080, height: 1080 });
    expect(m.a).toBeCloseTo(0);
    expect(m.b).toBeCloseTo(2);
    expect(m.c).toBeCloseTo(-1);
    expect(m.d).toBeCloseTo(0);
  });
});

// A recording fake 2D context: every call becomes one log entry (numbers rounded to 3 decimals).
const r = (v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0 : v);
function fakeCtx() {
  const log: unknown[][] = [];
  let alpha = 1;
  const stack: number[] = [];
  const ctx = {
    clearRect: (...a: number[]) => log.push(['clearRect', ...a.map(r)]),
    save: () => (stack.push(alpha), log.push(['save'])),
    restore: () => ((alpha = stack.pop() ?? 1), log.push(['restore'])),
    setTransform: (...a: number[]) => log.push(['setTransform', ...a.map(r)]),
    drawImage: (src: { name?: string }, ...a: number[]) => log.push(['drawImage', src.name ?? '?', ...a.map(r)]),
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(v: number) {
      alpha = v;
      log.push(['globalAlpha', v]);
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}
function fakeSources(closed: string[] = [], throwOnDraw = false): RenderSources {
  return {
    frame: async (assetId) => {
      const f: DecodedFrame & { name: string } = {
        name: assetId,
        width: 1920,
        height: 1080,
        draw: (c, ...a) => {
          if (throwOnDraw) throw new Error('boom');
          (c as unknown as { drawImage(s: unknown, ...n: number[]): void }).drawImage(f, ...a);
        },
        close: () => void closed.push(assetId),
      };
      return f;
    },
    image: async (assetId) => ({ name: assetId, width: 400, height: 400 }) as { width: number; height: number },
  };
}
const stage = { width: 1280, height: 720 };

describe('drawFrame', () => {
  it('golden draw log: main video under a transformed overlay image', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', 0, 10 * F)];
    p.tracks.overlay = [track('o', [image('i', 0, 10 * F, { transform: { x: 150, y: -75, scaleX: 0.5, scaleY: 0.5, rotate: 0 }, opacity: 0.5 })])];
    const { ctx, log } = fakeCtx();
    const out = await drawFrame(ctx, buildRenderScene(p), 2 * F, stage, fakeSources());
    expect(out).toEqual({ drawn: ['m', 'i'] });
    expect(log).toEqual([
      ['clearRect', 0, 0, 1280, 720],
      ['save'],
      ['setTransform', 1, 0, 0, 1, 640, 360],
      ['globalAlpha', 1],
      ['drawImage', 'a-m', -640, -360, 1280, 720],
      ['restore'],
      ['save'],
      ['setTransform', 0.5, 0, 0, 0.5, 740, 310],
      ['globalAlpha', 0.5],
      ['drawImage', 'a-i', -360, -360, 720, 720],
      ['restore'],
    ]);
  });
  it('identity transform draws the same rect as drawContained', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [image('i', 0, F)];
    const { ctx, log } = fakeCtx();
    await drawFrame(ctx, buildRenderScene(p), 0, stage, fakeSources());
    const box = containRect(400, 400, 1280, 720);
    const [, x, y, w, h] = log.find((l) => l[0] === 'drawImage')!.slice(1) as number[];
    const m = nodeMatrix(identityTransform(), stage);
    expect([m.e + (x as number), m.f + (y as number), w, h]).toEqual([box.x, box.y, box.width, box.height]);
  });
  it('opacity is set on the node and restored after it', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', 0, F, { opacity: 0.5 })];
    const { ctx, log } = fakeCtx();
    await drawFrame(ctx, buildRenderScene(p), 0, stage, fakeSources());
    expect(log.map((l) => l[0])).toEqual(['clearRect', 'save', 'setTransform', 'globalAlpha', 'drawImage', 'restore']);
    expect(log[3]).toEqual(['globalAlpha', 0.5]);
    expect(ctx.globalAlpha).toBe(1);
  });
  it('closes frames after drawing and when drawing throws', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', 0, F)];
    p.tracks.overlay = [track('o', [video('v', 0, F)])];
    const closed: string[] = [];
    await drawFrame(fakeCtx().ctx, buildRenderScene(p), 0, stage, fakeSources(closed));
    expect(closed).toEqual(['a-m', 'a-v']);
    const closed2: string[] = [];
    await expect(drawFrame(fakeCtx().ctx, buildRenderScene(p), 0, stage, fakeSources(closed2, true))).rejects.toThrow('boom');
    expect(closed2).toEqual(['a-m', 'a-v']);
  });
  it('skips a node whose source is missing', async () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', 0, F)];
    const sources = { ...fakeSources(), frame: async () => null };
    expect(await drawFrame(fakeCtx().ctx, buildRenderScene(p), 0, stage, sources)).toEqual({ drawn: [] });
  });
});

describe('data-frame-asset selection', () => {
  it('names the topmost drawn video or image, skipping text, sticker and graphic', () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [video('m', 0, F)];
    p.tracks.overlay = [
      track('o0', [{ ...base, id: 't', name: 't', type: 'text', startTime: 0, duration: F, content: 'x' } as EditorElement]),
      track('o1', [image('i', 0, F)]),
    ];
    const drawn = ['m', 'i', 't']; // scene order: main, overlay 1, overlay 0
    expect(topDrawnAsset(p, drawn)).toBe('a-i');
    expect(topDrawnAsset(p, [])).toBe('');
  });
});
