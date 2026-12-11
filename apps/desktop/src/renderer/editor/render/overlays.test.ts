import { defaultTextStyle, emptyEditorProject, type EditorElement } from '@kine/schema';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { drawFrame } from './draw';
import { BLACK, WHITE, hexColor } from './graphics/params';
import { buildDefaultGraphicInstance, DEFAULT_GRAPHIC_SOURCE_SIZE, getGraphicDefinition, resolveGraphicParams } from './graphics';
import { graphicSourceKey } from './nodes/graphic-node';
import { buildRenderScene } from './scene';
import { buildStickerId, parseStickerId } from './stickers/sticker-id';
import { getShapeKeys } from './stickers/providers/shapes';
import { getStickerProvider, resolveSticker } from './stickers/resolver';
import { getTextBackgroundRect, measureTextBlock } from './text/layout';
import { measureTextElement } from './text/measure';
import { resolveTextLayout } from './text/primitives';

const RED = hexColor(0xff0000);
type Call = string;
/** A context that logs every call and property write; measureText is 10 px per character. */
function fakeCtx(log: Call[]): CanvasRenderingContext2D {
  const fmt = (a: unknown[]) => a.map((v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : typeof v === 'object' ? '[obj]' : String(v))).join(',');
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(t, key: string) {
      if (key in t) return t[key];
      if (key === 'measureText') return (s: string) => ({ width: s.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (key === 'canvas') return { width: 512, height: 512 };
      return (...a: unknown[]) => void log.push(`${key}(${fmt(a)})`);
    },
    set(t, key: string, value) {
      t[key] = value;
      log.push(`${key}=${fmt([value])}`);
      return true;
    },
    has: (t, key: string) => key !== 'letterSpacing' && key in t,
  }) as unknown as CanvasRenderingContext2D;
}

const sourceLogs: Call[][] = [];
beforeAll(() => {
  class FakePath2D {
    constructor() {
      return new Proxy(this, { get: (t, k) => (k in t ? (t as never)[k] : () => undefined) });
    }
  }
  vi.stubGlobal('Path2D', FakePath2D);
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(public width: number, public height: number) {}
      getContext() {
        const log: Call[] = [];
        sourceLogs.push(log);
        return fakeCtx(log);
      }
    },
  );
});
afterEach(() => (sourceLogs.length = 0));

const base = { trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const };
const text = (extra: Partial<EditorElement> = {}) => ({ ...base, id: 't', name: 't', type: 'text', startTime: 0, duration: 1000, content: 'Hi\nthere', ...extra }) as EditorElement;
const sticker = (id: string) => ({ ...base, id: 's', name: 's', type: 'sticker', startTime: 0, duration: 1000, stickerId: id }) as EditorElement;
const graphic = (definitionId: string, params = {}) => ({ ...base, id: 'g', name: 'g', type: 'graphic', startTime: 0, duration: 1000, definitionId, params }) as EditorElement;
const sources = { frame: async () => null, image: async () => null };
const stage = { width: 640, height: 360 };

describe('text layout', () => {
  const ctx = fakeCtx([]);
  const measure = (content: string, style = defaultTextStyle()) => measureTextElement({ content, style, canvasHeight: 90, ctx });
  it('breaks lines on \\n', () => {
    const m = measure('ab\ncdef\n');
    expect(m.lines).toEqual(['ab', 'cdef', '']);
    expect(m.block.maxWidth).toBe(40);
    expect(m.block.height).toBeCloseTo(3 * 15 * 1.2);
    expect(m.block.visualCenterOffset).toBeCloseTo(15 * 1.2);
  });
  it('offsets the box by alignment', () => {
    const block = { visualCenterOffset: 0, height: 20, maxWidth: 100 };
    const bg = { enabled: true, color: BLACK, paddingX: 0, paddingY: 0, offsetX: 0, offsetY: 0 };
    expect(getTextBackgroundRect({ textAlign: 'left', block, background: bg })!.left).toBe(0);
    expect(getTextBackgroundRect({ textAlign: 'center', block, background: bg })!.left).toBe(-50);
    expect(getTextBackgroundRect({ textAlign: 'right', block, background: bg })!.left).toBe(-100);
  });
  it('clamps fontSize to 5..300', () => {
    const at = (fontSize: number) => resolveTextLayout({ content: 'x', fontSize, fontFamily: 'Arial', fontWeight: 'normal', fontStyle: 'normal', textAlign: 'center' }, 90).scaledFontSize;
    expect(at(1)).toBe(5);
    expect(at(15)).toBe(15);
    expect(at(1000)).toBe(300);
  });
  it('scales the background padding by the font ratio (and the stage)', () => {
    const block = measureTextBlock([{ width: 100 } as TextMetrics], 20);
    const bg = { enabled: true, color: BLACK, paddingX: 30, paddingY: 42, offsetX: 0, offsetY: 0 };
    const one = getTextBackgroundRect({ textAlign: 'center', block, background: bg, fontSizeRatio: 1 })!;
    const two = getTextBackgroundRect({ textAlign: 'center', block, background: bg, fontSizeRatio: 2 })!;
    expect(one.width).toBe(100 + 60);
    expect(two.width).toBe(100 + 120);
    expect(two.height).toBe(20 + 168);
    expect(getTextBackgroundRect({ textAlign: 'center', block, background: bg, fontSizeRatio: 2, stageScale: 0.5 })!.width).toBe(100 + 60);
  });
  it('reads an absent style as defaultTextStyle', () => {
    const p = emptyEditorProject();
    p.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: [text()] }];
    const node = buildRenderScene(p).children[0] as { params: { style: unknown } };
    expect(node.params.style).toEqual(defaultTextStyle());
  });
});

describe('graphics', () => {
  for (const id of ['rectangle', 'ellipse', 'polygon', 'star']) {
    it(`${id} renders its default params on a fake context`, () => {
      const log: Call[] = [];
      const def = getGraphicDefinition(id);
      const params = buildDefaultGraphicInstance(id).params;
      expect(() => def.render({ ctx: fakeCtx(log), params, width: 64, height: 64 })).not.toThrow();
      expect(log[0]).toBe('clearRect(0,0,64,64)');
      expect(log).toContain(`fillStyle=${WHITE}`);
    });
  }
  it('changes the cache key with params', () => {
    const def = getGraphicDefinition('rectangle');
    const a = graphicSourceKey('rectangle', resolveGraphicParams(def, {}));
    const b = graphicSourceKey('rectangle', resolveGraphicParams(def, { fill: RED }));
    expect(a).not.toBe(b);
    expect(a).toBe(graphicSourceKey('rectangle', resolveGraphicParams(def, {})));
  });
  it('re-renders the node source only when params change', () => {
    const p = emptyEditorProject();
    p.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: [graphic('star')] }];
    const node = buildRenderScene(p).children[0] as unknown as { getSource(): unknown };
    expect(node.getSource()).toBe(node.getSource());
    expect(sourceLogs).toHaveLength(1);
    expect(DEFAULT_GRAPHIC_SOURCE_SIZE).toBe(512);
  });
});

describe('stickers', () => {
  it('round-trips parse and build', () => {
    expect(parseStickerId('shapes:star')).toEqual({ providerId: 'shapes', providerValue: 'star' });
    expect(buildStickerId('shapes', 'a:b')).toBe('shapes:a:b');
    expect(parseStickerId(buildStickerId('shapes', 'a:b'))).toEqual({ providerId: 'shapes', providerValue: 'a:b' });
    expect(() => parseStickerId('nocolon')).toThrow();
  });
  it('resolves every shapes preset', () => {
    getStickerProvider('shapes');
    for (const key of getShapeKeys()) expect(resolveSticker(`shapes:${key}`), key).not.toBeNull();
    expect(resolveSticker('shapes:triangle')!.params.sides).toBe(3);
  });
  it('does not bundle flags and does not throw on an unknown id', () => {
    expect(resolveSticker('flags:us')).toBeNull();
    expect(resolveSticker('shapes:nope')).toBeNull();
    expect(resolveSticker('garbage')).toBeNull();
  });
  it('browses and searches the shapes presets', async () => {
    const provider = getStickerProvider('shapes')!;
    const all = await provider.browse({});
    expect(all.sections[0]!.items.map((i) => i.id)).toEqual(['shapes:rectangle', 'shapes:ellipse', 'shapes:polygon', 'shapes:star']);
    const hit = await provider.search({ query: 'circle' });
    expect(hit.items.map((i) => i.id)).toEqual(['shapes:ellipse']);
  });
  it('draws nothing for an unknown sticker', async () => {
    const p = emptyEditorProject();
    p.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: [sticker('flags:us')] }];
    const log: Call[] = [];
    const { drawn } = await drawFrame(fakeCtx(log), buildRenderScene(p), 0, stage, sources);
    expect(drawn).toEqual([]);
    expect(log.some((c) => c.startsWith('drawImage'))).toBe(false);
  });
});

describe('golden draw log', () => {
  it('draws one text, one sticker and one graphic with transforms', async () => {
    const p = emptyEditorProject();
    const t = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 };
    p.tracks.overlay = [
      {
        id: 'o',
        name: 'o',
        muted: false,
        hidden: false,
        elements: [
          graphic('rectangle', { fill: RED }),
          { ...sticker('shapes:star'), id: 's', transform: { ...t, x: 300, rotate: 90 }, opacity: 0.5 } as EditorElement,
          { ...text({ content: 'Kine' }), id: 't', transform: { ...t, y: 400, scaleX: 2, scaleY: 2 } } as EditorElement,
        ],
      },
    ];
    const log: Call[] = [];
    const { drawn } = await drawFrame(fakeCtx(log), buildRenderScene(p), 0, stage, sources);
    expect(drawn).toEqual(['g', 's', 't']);
    expect(log).toEqual(GOLDEN);
  });
});

const GOLDEN: string[] = [
  'clearRect(0,0,640,360)',
  // rectangle graphic: 512 reference px at k = 1/3
  'save()',
  'setTransform(1,0,0,1,320,180)',
  'globalAlpha=1',
  'drawImage([obj],-85.333,-85.333,170.667,170.667)',
  'restore()',
  // star sticker: 200 px box, x 300, rotated 90, opacity 0.5
  'save()',
  'setTransform(0,1,-1,0,420,180)',
  'globalAlpha=0.5',
  'drawImage([obj],-33.333,-33.333,66.667,66.667)',
  'restore()',
  // text: measured, then drawn at 15 * 360 / 90 = 60 px, scale 2, y 400 * k
  'save()',
  'font=normal normal 60px "Arial", sans-serif',
  'textBaseline=middle',
  'restore()',
  'save()',
  'setTransform(2,0,0,2,320,313.333)',
  'globalAlpha=1',
  'font=normal normal 60px "Arial", sans-serif',
  'textAlign=center',
  'textBaseline=middle',
  `fillStyle=${WHITE}`,
  'fillText(Kine,0,0)',
  'restore()',
];
