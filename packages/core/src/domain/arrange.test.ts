import { describe, expect, it } from 'vitest';
import { arrange, resolveOverlap } from './arrange';

const KINDS = ['idea', 'script', 'elements', 'scenes', 'shots', 'film', 'editor'] as const;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomGraph(seed: number) {
  const r = rng(seed);
  const nodes: { id: string; kind: string; w: number; h: number; order: number }[] = [];
  let n = 0;
  for (const kind of KINDS) {
    const count = kind === 'shots' ? 1 + Math.floor(r() * 5) : 1;
    for (let i = 0; i < count; i++) {
      nodes.push({
        id: `n${String(n++).padStart(3, '0')}`,
        kind,
        w: 100 + Math.floor(r() * 300),
        h: 60 + Math.floor(r() * 400),
        order: i,
      });
    }
  }
  const edges: { from: string; to: string }[] = [];
  for (let i = 1; i < nodes.length; i++) {
    if (r() < 0.25) continue; // leave some edgeless
    const j = Math.floor(r() * i);
    if (nodes[j]!.kind !== nodes[i]!.kind) edges.push({ from: nodes[j]!.id, to: nodes[i]!.id });
  }
  return { nodes, edges };
}

describe('arrange', () => {
  it('property: no overlap (24 px gap), deterministic, edges left to right', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { nodes, edges } = randomGraph(seed);
      const out = arrange(nodes, edges);
      expect(arrange(nodes, edges)).toEqual(out);
      expect(out).toHaveLength(nodes.length);
      const pos = new Map(out.map((p) => [p.id, p]));
      const size = new Map(nodes.map((x) => [x.id, x]));
      for (let i = 0; i < out.length; i++) {
        for (let j = i + 1; j < out.length; j++) {
          const a = out[i]!;
          const b = out[j]!;
          const sa = size.get(a.id)!;
          const sb = size.get(b.id)!;
          const apart =
            a.x + sa.w + 24 <= b.x ||
            b.x + sb.w + 24 <= a.x ||
            a.y + sa.h + 24 <= b.y ||
            b.y + sb.h + 24 <= a.y;
          expect(apart).toBe(true);
        }
      }
      for (const e of edges) {
        const f = pos.get(e.from)!;
        const t = pos.get(e.to)!;
        expect(t.x).toBeGreaterThanOrEqual(f.x + size.get(e.from)!.w);
      }
    }
  });

  it('places an edgeless node right of the first node of the nearest earlier kind', () => {
    const nodes = [
      { id: 'a', kind: 'idea', w: 200, h: 100, order: 0 },
      { id: 'b', kind: 'script', w: 200, h: 100, order: 0 },
      { id: 'c', kind: 'film', w: 200, h: 100, order: 0 },
    ];
    const out = arrange(nodes, []);
    const p = new Map(out.map((x) => [x.id, x]));
    expect(p.get('b')!.x).toBeGreaterThanOrEqual(p.get('a')!.x + 200);
    expect(p.get('c')!.x).toBeGreaterThanOrEqual(p.get('b')!.x + 200);
  });

  it('returns integer top-left positions', () => {
    const out = arrange([{ id: 'a', kind: 'idea', w: 121, h: 77, order: 0 }], []);
    expect(Number.isInteger(out[0]!.x) && Number.isInteger(out[0]!.y)).toBe(true);
  });
});

describe('resolveOverlap', () => {
  const rects = [
    { id: 'a', x: 0, y: 0, w: 100, h: 100 },
    { id: 'b', x: 50, y: 50, w: 100, h: 100 },
  ];
  it('keeps a free position', () => {
    expect(resolveOverlap([{ ...rects[0]! }, { id: 'b', x: 500, y: 500, w: 100, h: 100 }], 'b')).toEqual({
      x: 500,
      y: 500,
    });
  });
  it('moves to the nearest free position, ties right first', () => {
    const out = resolveOverlap(rects, 'b');
    // 24 px steps from (50,50): x=146 is the first clear column right; y=146 down is equally far; right wins
    expect(out).toEqual({ x: 146, y: 50 });
  });
  it('result never intersects (24 px gap) in random cases', () => {
    const r = rng(7);
    for (let k = 0; k < 50; k++) {
      const rs = Array.from({ length: 6 }, (_, i) => ({
        id: `r${i}`,
        x: Math.floor(r() * 300),
        y: Math.floor(r() * 300),
        w: 80 + Math.floor(r() * 120),
        h: 80 + Math.floor(r() * 120),
      }));
      const p = resolveOverlap(rs, 'r0');
      const me = rs[0]!;
      for (const o of rs.slice(1)) {
        const apart =
          p.x + me.w + 24 <= o.x || o.x + o.w + 24 <= p.x || p.y + me.h + 24 <= o.y || o.y + o.h + 24 <= p.y;
        expect(apart).toBe(true);
      }
    }
  });
});
