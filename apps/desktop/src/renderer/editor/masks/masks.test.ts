import { EditorMaskSchema, type EditorMask } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { hexColor, WHITE } from '../render/graphics/params';
import { buildDefaultMask, featherFilter, MASK_TYPES, masksRegistry } from './index';
import type { MaskCtx } from './geometry';

const r = (v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0 : v);
/** A context that records every method call and property write as one log entry. */
function recorder(): { ctx: MaskCtx; log: unknown[][] } {
  const log: unknown[][] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, key: string) => (key === 'createLinearGradient' ? (...a: number[]) => (log.push([key, ...a.map(r)]), { addColorStop: (...s: unknown[]) => log.push(['stop', ...s]) }) : (...a: unknown[]) => log.push([key, ...a.map(r)])),
    set: (_t, key: string, v: unknown) => (log.push([key, typeof v === 'string' ? v : 'obj']), true),
  });
  return { ctx: ctx as unknown as MaskCtx, log };
}
const RED = hexColor(0xff0000);
const stage = { width: 1280, height: 720 };
const box = { width: 400, height: 200 };
const draw = (mask: EditorMask, what: 'drawMask' | 'drawStroke' = 'drawMask') => {
  const { ctx, log } = recorder();
  const def = masksRegistry.get(mask.type);
  (def[what] as (c: MaskCtx, p: unknown, b: typeof box, s: typeof stage) => void)(ctx, mask.params, box, stage);
  return log;
};
const withParams = <T extends EditorMask>(m: T, p: Record<string, unknown>): T => ({ ...m, params: { ...m.params, ...p } }) as T;

describe('defaults', () => {
  it.each(MASK_TYPES)('%s defaults parse with the v6 schema', (type) => {
    const m = buildDefaultMask(type, 'm1');
    expect(EditorMaskSchema.parse(m)).toEqual(m);
    expect(m.params).toMatchObject({ feather: 0, inverted: false, strokeColor: WHITE, strokeWidth: 0, strokeAlign: 'center' });
  });
  it('upstream default values', () => {
    expect(buildDefaultMask('rectangle', 'a').params).toMatchObject({ width: 0.6, height: 0.6, scale: 1, rotation: 0 });
    expect(buildDefaultMask('rectangle', 'a', { width: 400, height: 200 }).params).toMatchObject({ width: 0.3, height: 0.6 });
    expect(buildDefaultMask('cinematic-bars', 'a').params).toMatchObject({ width: Math.SQRT2, height: 0.6 });
    expect(buildDefaultMask('text', 'a').params).toMatchObject({ content: 'Mask', fontFamily: 'Arial', lineHeight: 1.2 });
    expect((buildDefaultMask('text', 'a').params as { fontSize: number }).fontSize).toBe(15);
    expect(buildDefaultMask('freeform', 'a').params).toMatchObject({ path: [], closed: false });
  });
});

describe('shapes at a 400 x 200 box', () => {
  it('rectangle: four rotated corners, filled white', () => {
    expect(draw(buildDefaultMask('rectangle', 'a'))).toEqual([
      ['beginPath'],
      ['moveTo', 80, 40],
      ['lineTo', 320, 40],
      ['lineTo', 320, 160],
      ['lineTo', 80, 160],
      ['closePath'],
      ['fillStyle', WHITE],
      ['fill'],
    ]);
  });
  it('ellipse: one ellipse call at the box centre', () => {
    expect(draw(buildDefaultMask('ellipse', 'a'))).toEqual([['beginPath'], ['ellipse', 200, 100, 120, 60, 0, 0, 6.283], ['fillStyle', WHITE], ['fill']]);
  });
  it('star: ten vertices, outer points first at the top', () => {
    const log = draw(buildDefaultMask('star', 'a'));
    expect(log.filter((l) => l[0] === 'moveTo' || l[0] === 'lineTo')).toHaveLength(10);
    expect(log[1]).toEqual(['moveTo', 200, 40]);
  });
  it('heart, diamond and bars trace closed paths', () => {
    expect(draw(buildDefaultMask('heart', 'a')).filter((l) => l[0] === 'bezierCurveTo')).toHaveLength(2);
    expect(draw(buildDefaultMask('diamond', 'a'))[1]).toEqual(['moveTo', 200, 40]);
    // bars: at least the full box width, 0.6 of the height
    expect(draw(buildDefaultMask('cinematic-bars', 'a')).slice(1, 3)).toEqual([['moveTo', -82.843, 40], ['lineTo', 482.843, 40]]);
  });
  it('split cuts at the centre: the right half polygon', () => {
    expect(draw(buildDefaultMask('split', 'a'))).toEqual([['fillStyle', WHITE], ['beginPath'], ['moveTo', 200, 0], ['lineTo', 400, 0], ['lineTo', 400, 200], ['lineTo', 200, 200], ['closePath'], ['fill']]);
  });
  it('split with feather uses a gradient across the line (feather x k / 2 each side)', () => {
    const log = draw(withParams(buildDefaultMask('split', 'a'), { feather: 54 }));
    expect(log[1]).toEqual(['createLinearGradient', 200 - 18, 100, 200 + 18, 100]);
    expect(log.at(-1)).toEqual(['fillRect', 0, 0, 400, 200]);
  });
  it('text draws white glyphs at the box centre, scaled and rotated', () => {
    const measureCtx = { save() {}, restore() {}, measureText: () => ({ width: 50, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 }) } as never;
    const { ctx, log } = recorder();
    const m = withParams(buildDefaultMask('text', 'a'), { scale: 2, rotation: 90 });
    masksRegistry.get('text').drawMask(ctx, m.params as never, box, stage, { measureCtx });
    const ops = log.map((l) => l[0]);
    expect(ops.slice(0, 4)).toEqual(['save', 'translate', 'scale', 'rotate']);
    expect(log[1]).toEqual(['translate', 200, 100]);
    expect(log.find((l) => l[0] === 'fillText')?.[1]).toBe('Mask');
    expect(log.find((l) => l[0] === 'fillStyle')).toEqual(['fillStyle', WHITE]);
  });
});

describe('activity', () => {
  it('open freeform paths and blank text masks are inactive', () => {
    expect(masksRegistry.get('freeform').isActive?.(buildDefaultMask('freeform', 'a').params as never)).toBe(false);
    expect(masksRegistry.get('text').isActive?.(withParams(buildDefaultMask('text', 'a'), { content: '  ' }).params as never)).toBe(false);
    expect(masksRegistry.get('text').isActive?.(buildDefaultMask('text', 'a').params as never)).toBe(true);
  });
  const pt = (id: string, x: number, y: number) => ({ id, x, y, inX: 0, inY: 0, outX: 0, outY: 0 });
  const tri = [pt('a', -0.25, -0.25), pt('b', 0.25, -0.25), pt('c', 0, 0.25)];
  it('a closed freeform path closes with a final curve and fills; an open one draws nothing', () => {
    const closed = withParams(buildDefaultMask('freeform', 'a'), { path: tri, closed: true });
    const log = draw(closed);
    expect(log[1]).toEqual(['moveTo', 100, 50]);
    expect(log.filter((l) => l[0] === 'bezierCurveTo')).toHaveLength(3);
    expect(log.map((l) => l[0]).slice(-3)).toEqual(['closePath', 'fillStyle', 'fill']);
    expect(draw(withParams(closed, { closed: false }))).toEqual([]);
  });
  it('freeform stroke inside clips by the fill (destination-in), outside cuts it (destination-out)', () => {
    const base = withParams(buildDefaultMask('freeform', 'a'), { path: tri, closed: true, strokeWidth: 4 });
    expect(draw(withParams(base, { strokeAlign: 'inside' }), 'drawStroke').some((l) => l[0] === 'globalCompositeOperation' && l[1] === 'destination-in')).toBe(true);
    expect(draw(withParams(base, { strokeAlign: 'outside' }), 'drawStroke').some((l) => l[1] === 'destination-out')).toBe(true);
    expect(draw(base, 'drawStroke').some((l) => l[0] === 'globalCompositeOperation')).toBe(false);
  });
});

describe('stroke and feather', () => {
  it('rectangle stroke 4 inside is the outline moved in by half the width, scaled by k = 2/3', () => {
    const m = withParams(buildDefaultMask('rectangle', 'a'), { strokeWidth: 6, strokeAlign: 'inside', strokeColor: RED });
    const log = draw(m, 'drawStroke');
    // width 4 px at k 2/3 -> offset -2: half sizes 120-2 and 60-2
    expect(log.slice(0, 3)).toEqual([['beginPath'], ['moveTo', 82, 42], ['lineTo', 318, 42]]);
    expect(log.slice(-3)).toEqual([['strokeStyle', RED], ['lineWidth', 'obj'], ['stroke']]);
  });
  it('feather 0 gives no filter; feather 30 at 720 high is blur(10px)', () => {
    expect(featherFilter(0, 720)).toBe('none');
    expect(featherFilter(30, 720)).toBe('blur(10px)');
    expect(featherFilter(20, 1080)).toBe('blur(10px)');
  });
});
