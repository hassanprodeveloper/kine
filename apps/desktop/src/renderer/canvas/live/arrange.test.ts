import { describe, expect, it, vi } from 'vitest';
import { ARRANGE_MS, arrangeEdges, createPlaceTracker, runArrange, sizeOf, sizedNodes } from './arrange';

const n = (id: string, o: object = {}) => ({ id, ...o });

describe('sizes', () => {
  it('prefers measured and falls back to width/height', () => {
    expect(sizeOf(n('a', { measured: { width: 10, height: 20 }, width: 1, height: 2 }))).toEqual({ id: 'a', w: 10, h: 20 });
    expect(sizeOf(n('a', { width: 5, height: 6 }))).toEqual({ id: 'a', w: 5, h: 6 });
    expect(sizeOf(n('a'))).toBeNull();
    expect(sizedNodes([n('a'), n('b', { width: 5, height: 6 })])).toEqual([{ id: 'b', w: 5, h: 6 }]);
  });
  it('sends edges as from/to, once per pair (a Scenes row edge leaves the Scenes node)', () => {
    expect(arrangeEdges([{ source: 's', target: 'x' }, { source: 's', target: 'x' }, { source: 's', target: 'y' }])).toEqual([
      { from: 's', to: 'x' },
      { from: 's', to: 'y' },
    ]);
  });
});

describe('runArrange', () => {
  it('sends one canvas.arrange, sets then clears the class, fits in 200 ms', async () => {
    const calls: string[] = [];
    let timer: (() => void) | undefined;
    const send = vi.fn(async () => {
      calls.push('send');
    });
    const fitView = vi.fn();
    await runArrange({
      nodes: [n('a', { measured: { width: 1, height: 2 } })],
      edges: [{ source: 'a', target: 'b' }],
      send,
      setArranging: (on) => calls.push(on ? 'on' : 'off'),
      fitView,
      setTimeout: (cb, ms) => {
        expect(ms).toBe(ARRANGE_MS);
        timer = cb;
      },
    });
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith({ nodes: [{ id: 'a', w: 1, h: 2 }], edges: [{ from: 'a', to: 'b' }] });
    expect(calls).toEqual(['on', 'send']);
    timer?.();
    expect(calls).toEqual(['on', 'send', 'off']);
    expect(fitView).toHaveBeenCalledWith({ duration: 200 });
  });
});

describe('place tracker', () => {
  it('sends nothing on open, and one place for a later node when it first measures', () => {
    const t = createPlaceTracker();
    expect(t.observe([n('a', { width: 1, height: 1 })])).toEqual([]);
    expect(t.observe([n('a', { width: 1, height: 1 }), n('b')])).toEqual([]);
    expect(t.observe([n('a', { width: 1, height: 1 }), n('b', { measured: { width: 3, height: 3 } })])).toEqual(['b']);
    expect(t.observe([n('a', { width: 1, height: 1 }), n('b', { measured: { width: 3, height: 3 } })])).toEqual([]);
  });

  it('takes the initial set from the first non-empty load, not the first render', () => {
    const t = createPlaceTracker();
    const a = n('a', { width: 1, height: 1 });
    const b = n('b', { width: 1, height: 1 });
    expect(t.observe([])).toEqual([]);
    expect(t.observe([a, b])).toEqual([]);
    expect(t.observe([a, b])).toEqual([]);
    expect(t.observe([a, b, n('c', { width: 2, height: 2 })])).toEqual(['c']);
  });
});
