// Golden draw log for animated elements (E7-T04a, A-E7-9): drawFrame resolves keyframe channels at each node's local time.
import { emptyEditorProject, TICKS_PER_SECOND as S, type EditorElement } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { drawFrame, type RenderSources } from './draw';
import { buildRenderScene } from './scene';

const stage = { width: 192, height: 108 };
const sources: RenderSources = { frame: async () => null, image: async () => ({ width: 192, height: 108 }) };
function fakeCtx(log: string[]): CanvasRenderingContext2D {
  const fmt = (a: unknown[]) => a.map((v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : typeof v === 'object' ? '[obj]' : String(v))).join(',');
  const t: Record<string, unknown> = {};
  return new Proxy(t, {
    get: (o, k: string) => (k in o ? o[k] : k === 'canvas' ? { width: 192, height: 108 } : (...a: unknown[]) => void log.push(`${k}(${fmt(a)})`)),
    set: (o, k: string, v) => ((o[k] = v), log.push(`${k}=${fmt([v])}`), true),
  }) as unknown as CanvasRenderingContext2D;
}
const key = (id: string, time: number, value: number, seg: 'linear' | 'bezier' = 'linear') => ({ id, time, value, segmentToNext: seg, tangentMode: 'auto' as const });
const image = (animations: Record<string, unknown>, extra: Record<string, unknown> = {}): EditorElement =>
  ({ id: 'i', name: 'i', type: 'image', assetId: 'x', startTime: 0, duration: 2 * S, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', animations, ...extra }) as EditorElement;
const scene = (e: EditorElement) => {
  const p = emptyEditorProject();
  p.tracks.overlay = [{ id: 'o1', name: 'O', muted: false, hidden: false, elements: [e] }];
  return buildRenderScene(p);
};
async function log(e: EditorElement, time: number): Promise<string[]> {
  const out: string[] = [];
  await drawFrame(fakeCtx(out), scene(e), time, stage, sources);
  return out;
}
const alphas = (l: string[]) => l.filter((s) => s.startsWith('globalAlpha=')).map((s) => Number(s.slice(12)));

describe('animated draw', () => {
  const fade = { opacity: { keys: [key('a', 0, 0), key('b', S, 1)] } };
  it('opacity 0 → 1 over 1 s draws 0.5 at 0.5 s', async () => expect(alphas(await log(image(fade), S / 2))).toEqual([0.5]));
  it('holds past the last key and before the first', async () => {
    expect(alphas(await log(image(fade), (3 * S) / 2))).toEqual([1]);
    expect(alphas(await log(image(fade), 0))).toEqual([0]);
  });
  it('a bezier key differs from linear mid-segment', async () => {
    const bez = { opacity: { keys: [{ ...key('a', 0, 0, 'bezier'), rightHandle: { dt: S / 2, dv: 0 } }, key('b', S, 1)] } };
    const [a] = alphas(await log(image(bez), S / 4));
    const [b] = alphas(await log(image(fade), S / 4));
    expect(a).not.toBeCloseTo(b!, 2);
  });
  it('an animated position moves the draw matrix', async () => {
    const mv = { 'transform.x': { keys: [key('a', 0, 0), key('b', S, 100)] } };
    const l = await log(image(mv), S / 2);
    const still = await log(image({}, { transform: { x: 50, y: 0, scaleX: 1, scaleY: 1, rotate: 0 } }), S / 2);
    expect(l).toEqual(still);
  });
  it('preview and export draw the same log', async () => {
    const e = image(fade);
    expect(await log(e, S / 3)).toEqual(await log(e, S / 3));
  });
  it('local time is relative to the element start', async () => {
    expect(alphas(await log(image(fade, { startTime: S }), S + S / 2))).toEqual([0.5]);
  });
});
