import { identityTransform, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { elementBounds, type BoundsSources } from './bounds';
import { referenceToStage, screenToStage, stageToReference } from './coords';
import { dragMove, dragRotate, dragScale, MIN_SCALE } from './handles';
import { hitTest } from './hit-test';

const sources: BoundsSources = { sourceSize: () => ({ width: 1920, height: 1080 }), textRect: () => ({ left: -50, top: -20, width: 100, height: 40 }) };
const stage = (h: number) => ({ width: (h * 16) / 9, height: h });

const base = { startTime: 0, duration: 1000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const };
const graphic = (id: string, x: number, y: number): EditorElement => ({ ...base, id, name: id, type: 'graphic', definitionId: 'rectangle', params: {}, transform: { ...identityTransform(), x, y } });
const project = (main: EditorElement[], overlay: EditorElement[][] = [], hiddenTrack = false): EditorProject =>
  ({
    tracks: {
      main: { id: 'main', name: 'Main', muted: false, hidden: false, elements: main },
      overlay: overlay.map((elements, i) => ({ id: `o${i}`, name: `O${i}`, muted: false, hidden: hiddenTrack, elements })),
      audio: [],
    },
  }) as unknown as EditorProject;

describe('coords', () => {
  it.each([720, 1080])('round-trips screen, stage and reference at stage height %i', (h) => {
    const s = stage(h);
    const rect = { left: 40, top: 10, width: 640, height: 360 };
    const p = screenToStage({ x: 360, y: 190 }, rect, s);
    expect(p.x).toBeCloseTo(s.width / 2);
    expect(p.y).toBeCloseTo(s.height / 2);
    const r = stageToReference({ x: s.width / 2 + (h / 1080) * 100, y: s.height / 2 - (h / 1080) * 50 }, s);
    expect(r.x).toBeCloseTo(100);
    expect(r.y).toBeCloseTo(-50);
    const back = referenceToStage(r, s);
    expect(back.x).toBeCloseTo(s.width / 2 + (h / 1080) * 100);
  });
});

describe('elementBounds', () => {
  it('contains a video in the stage, then applies position, scale and rotation', () => {
    const s = stage(720);
    const el = { ...graphic('v', 0, 0), type: 'video', assetId: 'a' } as unknown as EditorElement;
    const b = elementBounds(el, s, sources);
    expect(b.width).toBeCloseTo(s.width);
    expect(b.height).toBeCloseTo(s.height);
    const moved = elementBounds({ ...el, transform: { x: 108, y: 0, scaleX: 0.5, scaleY: 0.5, rotate: 0 } } as EditorElement, s, sources);
    expect(moved.cx).toBeCloseTo(s.width / 2 + 72);
    expect(moved.width).toBeCloseTo(s.width / 2);
  });
  it('sizes graphics at 512 and stickers at 200 reference px, scaled by the stage', () => {
    expect(elementBounds(graphic('g', 0, 0), stage(540), sources).width).toBeCloseTo(256);
    const st = { ...graphic('s', 0, 0), type: 'sticker', stickerId: 'x' } as unknown as EditorElement;
    expect(elementBounds(st, stage(540), sources).width).toBeCloseTo(100);
  });
  it('gives four corners that follow the rotation', () => {
    const b = elementBounds({ ...graphic('g', 0, 0), transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 90 } } as EditorElement, stage(1080), sources);
    expect(b.corners[0]!.x).toBeCloseTo(b.cx + 256);
    expect(b.corners[0]!.y).toBeCloseTo(b.cy - 256);
  });
  it('offsets a text box by its visual rect', () => {
    const t = { ...graphic('t', 0, 0), type: 'text', content: 'x' } as unknown as EditorElement;
    const b = elementBounds(t, stage(1080), { ...sources, textRect: () => ({ left: 10, top: -20, width: 100, height: 40 }) });
    expect(b.cx).toBeCloseTo(960 + 60);
    expect(b.width).toBeCloseTo(100);
  });
});

describe('hitTest', () => {
  const s = stage(1080);
  const at = (x: number, y: number) => ({ x: s.width / 2 + x, y: s.height / 2 + y });
  it('picks the overlay over main and skips hidden elements and tracks', () => {
    const main = graphic('main', 0, 0);
    const over = graphic('over', 0, 0);
    expect(hitTest(project([main], [[over]]), 10, at(0, 0), s, sources)).toBe('over');
    expect(hitTest(project([main], [[{ ...over, hidden: true }]]), 10, at(0, 0), s, sources)).toBe('main');
    expect(hitTest(project([main], [[over]], true), 10, at(0, 0), s, sources)).toBe('main');
  });
  it('returns null off every box and outside the element time', () => {
    expect(hitTest(project([], [[graphic('g', 0, 0)]]), 10, at(600, 0), s, sources)).toBeNull();
    expect(hitTest(project([], [[graphic('g', 0, 0)]]), 5000, at(0, 0), s, sources)).toBeNull();
  });
  it('tests a rotated box', () => {
    const rot = { ...graphic('g', 0, 0), transform: { x: 0, y: 0, scaleX: 1, scaleY: 0.2, rotate: 90 } } as EditorElement;
    expect(hitTest(project([], [[rot]]), 10, at(0, 200), s, sources)).toBe('g');
    expect(hitTest(project([], [[rot]]), 10, at(200, 0), s, sources)).toBeNull();
  });
});

describe('drags', () => {
  const s = stage(720);
  const start = identityTransform();
  it('moves by the reference amount', () => {
    const t = dragMove(start, { x: 48, y: -24 }, s);
    expect(t.x).toBeCloseTo(72);
    expect(t.y).toBeCloseTo(-36);
  });
  it('scales uniformly from a corner: twice the distance doubles', () => {
    const o = { x: 640, y: 360 };
    const t = dragScale(start, o, { x: 740, y: 360 }, { x: 840, y: 360 });
    expect(t.scaleX).toBeCloseTo(2);
    expect(t.scaleY).toBeCloseTo(2);
  });
  it('never scales below the minimum nor to a non-finite value', () => {
    const o = { x: 0, y: 0 };
    expect(dragScale(start, o, { x: 100, y: 0 }, { x: 0, y: 0 }).scaleX).toBe(MIN_SCALE);
    expect(Number.isFinite(dragScale(start, o, { x: 0, y: 0 }, { x: 5, y: 5 }).scaleX)).toBe(true);
  });
  it('rotates by the pointer angle and snaps to 15 degrees with shift', () => {
    const o = { x: 0, y: 0 };
    const free = dragRotate(start, o, { x: 0, y: -100 }, { x: 100, y: -90 }, false);
    expect(free.rotate).toBeGreaterThan(40);
    expect(free.rotate).toBeLessThan(50);
    const snapped = dragRotate(start, o, { x: 0, y: -100 }, { x: 100, y: -90 }, true);
    expect(snapped.rotate % 15).toBe(0);
  });
});

describe('animated hit-test and bounds (E7-T04a)', () => {
  const s = stage(1080);
  const at = (x: number, y: number) => ({ x: s.width / 2 + x, y: s.height / 2 + y });
  const key = (id: string, time: number, value: number) => ({ id, time, value, segmentToNext: 'linear' as const, tangentMode: 'auto' as const });
  const moving = { ...graphic('g', 0, 0), duration: 120_000, animations: { 'transform.x': { keys: [key('a', 0, 0), key('b', 120_000, 400)] } } } as EditorElement;
  it('the box sits where the playhead draws it', () => {
    const b = elementBounds(moving, s, sources, 60_000);
    expect(b.cx).toBeCloseTo(s.width / 2 + 200 * (s.height / 1080), 3);
    expect(elementBounds(moving, s, sources).cx).toBeCloseTo(s.width / 2, 3);
  });
  it('hit-tests the animated position', () => {
    const p = project([], [[moving]]);
    expect(hitTest(p, 0, at(0, 0), s, sources)).toBe('g');
    expect(hitTest(p, 120_000 - 1, at(0, 0), s, sources)).toBeNull();
    expect(hitTest(p, 120_000 - 1, at(400, 0), s, sources)).toBe('g');
  });
});
