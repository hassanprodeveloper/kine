import dagre from '@dagrejs/dagre';

/** DL-74 (2), (3), DL-75. Pure layout helpers; dagre is used only here. */

const PIPELINE = ['idea', 'script', 'elements', 'scenes', 'shots', 'film', 'editor'];
const NODESEP = 48;
const RANKSEP = 80;
const GAP = 24;

export interface ArrangeNode {
  id: string;
  kind: string;
  w: number;
  h: number;
  order: number;
}
export interface ArrangeEdge {
  from: string;
  to: string;
}

function kindRank(kind: string): number {
  const i = PIPELINE.indexOf(kind);
  return i === -1 ? PIPELINE.length : i;
}

export function arrange(
  nodes: ArrangeNode[],
  edges: ArrangeEdge[],
): { id: string; x: number; y: number }[] {
  const sorted = [...nodes].sort(
    (a, b) =>
      kindRank(a.kind) - kindRank(b.kind) ||
      a.order - b.order ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: NODESEP, ranksep: RANKSEP, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of sorted) g.setNode(n.id, { width: n.w, height: n.h });

  const ids = new Set(sorted.map((n) => n.id));
  const linked = new Set<string>();
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    g.setEdge(e.from, e.to);
    linked.add(e.from);
    linked.add(e.to);
  }
  // Hidden layout edge for edgeless nodes: from the first node of the nearest earlier kind present.
  for (const n of sorted) {
    if (linked.has(n.id)) continue;
    const r = kindRank(n.kind);
    let anchor: ArrangeNode | undefined;
    for (const c of sorted) {
      const cr = kindRank(c.kind);
      if (cr < r && (!anchor || cr > kindRank(anchor.kind))) anchor = c;
    }
    if (anchor) g.setEdge(anchor.id, n.id);
  }

  dagre.layout(g);
  return sorted.map((n) => {
    const p = g.node(n.id);
    return { id: n.id, x: Math.round(p.x - n.w / 2), y: Math.round(p.y - n.h / 2) };
  });
}

interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Nearest position (24 px steps, ties right, down, left, up) where `id` clears every other rect by 24 px. */
export function resolveOverlap(rects: Rect[], id: string): { x: number; y: number } {
  const me = rects.find((r) => r.id === id);
  if (!me) throw new Error(`resolveOverlap: unknown id ${id}`);
  const others = rects.filter((r) => r.id !== id);
  const free = (x: number, y: number) =>
    others.every(
      (o) =>
        x + me.w + GAP <= o.x || o.x + o.w + GAP <= x || y + me.h + GAP <= o.y || o.y + o.h + GAP <= y,
    );
  if (free(me.x, me.y)) return { x: me.x, y: me.y };
  const dirs: [number, number][] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  for (let ring = 1; ; ring++) {
    // candidates at Chebyshev ring `ring`, ordered by Euclidean distance then direction preference
    const cands: { x: number; y: number; d: number; t: number }[] = [];
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const d = dx * dx + dy * dy;
        let t = 4;
        dirs.forEach(([ux, uy], i) => {
          if (Math.sign(dx) === ux && Math.sign(dy) === uy && t === 4) t = i;
        });
        if (t === 4) t = 4 + (dx > 0 ? 0 : dy > 0 ? 1 : dx < 0 ? 2 : 3);
        cands.push({ x: me.x + dx * GAP, y: me.y + dy * GAP, d, t });
      }
    }
    cands.sort((a, b) => a.d - b.d || a.t - b.t);
    // a farther ring can hold a closer point only if d is smaller; ring order is monotone enough
    // because min d on ring r+1 is (r+1)^2 > max-needed? not guaranteed, so scan the next ring too.
    const hit = cands.find((c) => free(c.x, c.y));
    if (hit) {
      const next = ringBest(me, ring + 1, free);
      return next && next.d < hit.d ? { x: next.x, y: next.y } : { x: hit.x, y: hit.y };
    }
  }
}

function ringBest(
  me: Rect,
  ring: number,
  free: (x: number, y: number) => boolean,
): { x: number; y: number; d: number } | undefined {
  let best: { x: number; y: number; d: number } | undefined;
  for (let dx = -ring; dx <= ring; dx++) {
    for (let dy = -ring; dy <= ring; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
      const d = dx * dx + dy * dy;
      if (best && d >= best.d) continue;
      if (free(me.x + dx * GAP, me.y + dy * GAP)) best = { x: me.x + dx * GAP, y: me.y + dy * GAP, d };
    }
  }
  return best;
}
