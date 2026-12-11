import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it, vi } from 'vitest';
import { BASE_PX_PER_SECOND } from './geometry';
import { ResizeInteraction, resolveResize, type ResizeHost } from './resize-interaction';

const TPS = 120_000;
const clip = (id: string, startTime: number, duration: number, trimEnd = 0) => ({ type: 'video' as const, id, name: id, startTime, duration, trimStart: 0, trimEnd, hidden: false, muted: false, origin: 'auto' as const, assetId: `a-${id}`, source: null });
function film(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [clip('c1', 0, 2 * TPS, 1 * TPS), clip('c2', 3 * TPS, 2 * TPS)];
  return p;
}
const px = (sec: number, zoom = 1) => sec * BASE_PX_PER_SECOND * zoom;
const base = { project: film(), fps: 24 as const, zoom: 1, playhead: 100 * TPS, snapping: false, id: 'c1', side: 'right' as const };

describe('resolveResize (E3-T03b)', () => {
  it('drags the end left by whole frames', () => {
    const r = resolveResize({ ...base, dxPx: -px(0.5) })!;
    expect(r.duration).toBe(2 * TPS - 0.5 * TPS);
    expect(r.deltaTime).toBe(-0.5 * TPS);
  });
  it('clamps at the source end and at the neighbour', () => {
    expect(resolveResize({ ...base, dxPx: px(0.5) })!.duration).toBe(2.5 * TPS);
    expect(resolveResize({ ...base, dxPx: px(5) })!.duration).toBe(3 * TPS); // trimEnd 1 s: the source ends at 3 s
    expect(resolveResize({ ...base, id: 'c2', dxPx: px(5) })!.duration).toBe(2 * TPS); // no source left
  });
  it('snaps within 10 px and not beyond', () => {
    const near = resolveResize({ ...base, snapping: true, playhead: 1.5 * TPS, dxPx: -px(0.5) + 6 })!;
    expect(near.snapTime).toBe(1.5 * TPS);
    expect(near.startTime + near.duration).toBe(1.5 * TPS);
    const far = resolveResize({ ...base, snapping: true, playhead: 1.5 * TPS, dxPx: -px(0.5) + 30 })!;
    expect(far.snapTime).toBeNull();
  });
  it('left edge moves start and trim', () => {
    const r = resolveResize({ ...base, side: 'left', dxPx: px(0.5) })!;
    expect(r.startTime).toBe(0.5 * TPS);
    expect(r.duration).toBe(1.5 * TPS);
  });
});

describe('ResizeInteraction', () => {
  const host = () => {
    const trim = vi.fn<ResizeHost['trim']>();
    const preview = vi.fn<ResizeHost['preview']>();
    const h: ResizeHost = { project: film, fps: () => 24, zoom: () => 1, playhead: () => 100 * TPS, snapping: () => false, selectedIds: () => [], select: vi.fn(), trim, preview };
    return Object.assign(h, { trim, preview });
  };
  it('commits one trim on release', () => {
    const h = host();
    const s = new ResizeInteraction(h);
    s.down(0, 'c1', 'right');
    s.move(-px(0.5));
    s.up();
    expect(h.trim).toHaveBeenCalledWith(['c1'], 'right', -0.5 * TPS);
    expect(h.preview).toHaveBeenLastCalledWith(null);
  });
  it('cancel commits nothing', () => {
    const h = host();
    const s = new ResizeInteraction(h);
    s.down(0, 'c1', 'right');
    s.move(-px(0.5));
    s.cancel();
    s.up();
    expect(h.trim).not.toHaveBeenCalled();
    expect(h.preview).toHaveBeenLastCalledWith(null);
  });
});
