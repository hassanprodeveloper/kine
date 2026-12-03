// Tidy up and place (DL-74; 13 §4 Root canvas layout). The engine owns the layout; the renderer sends what only it
// knows: the measured sizes and the edges. `node.measured` is UNVERIFIED in the docs, so a size falls back to
// `width`/`height` (arrange.test.ts covers the fallback).
import type { Edge, Node } from '@xyflow/react';
import styles from './arranging.module.css';

export const ARRANGING_CLASS = styles['k-canvas--arranging'] ?? 'k-canvas--arranging';
/** M2: the one transform transition on the canvas, 200 ms. */
export const ARRANGE_MS = 200;

export interface SizedNode {
  id: string;
  w: number;
  h: number;
}

type SizeSource = Pick<Node, 'id' | 'measured' | 'width' | 'height'>;

/** The node's size, or null while it is not measured. */
export function sizeOf(n: SizeSource): SizedNode | null {
  const w = n.measured?.width ?? n.width;
  const h = n.measured?.height ?? n.height;
  if (typeof w !== 'number' || typeof h !== 'number' || !(w > 0) || !(h > 0)) return null;
  return { id: n.id, w, h };
}

export function sizedNodes(nodes: readonly SizeSource[]): SizedNode[] {
  return nodes.flatMap((n) => sizeOf(n) ?? []);
}

/** Edges as `{from, to}`; a Scenes row edge already has the Scenes node as its source (edges.tsx). One per pair. */
export function arrangeEdges(edges: readonly Pick<Edge, 'source' | 'target'>[]): { from: string; to: string }[] {
  const seen = new Set<string>();
  const out: { from: string; to: string }[] = [];
  for (const e of edges) {
    const key = `${e.source}>${e.target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from: e.source, to: e.target });
  }
  return out;
}

export interface ArrangeDeps {
  nodes: readonly SizeSource[];
  edges: readonly Pick<Edge, 'source' | 'target'>[];
  send(payload: { nodes: SizedNode[]; edges: { from: string; to: string }[] }): Promise<unknown>;
  setArranging(on: boolean): void;
  /** DL-92: after the positions are applied, move the view (the caller reads the selection and the nodes then). */
  focus(opts: { duration: number }): unknown;
  setTimeout?(cb: () => void, ms: number): unknown;
}

/** Tidy up: one `canvas.arrange`, the arranging state for 200 ms, then a 200 ms centring (DL-92). */
export async function runArrange(d: ArrangeDeps): Promise<void> {
  const later = d.setTimeout ?? ((cb: () => void, ms: number) => globalThis.setTimeout(cb, ms));
  d.setArranging(true);
  later(() => d.setArranging(false), ARRANGE_MS);
  try {
    await d.send({ nodes: sizedNodes(d.nodes), edges: arrangeEdges(d.edges) });
  } catch (err) {
    d.setArranging(false);
    throw err;
  }
  void d.focus({ duration: ARRANGE_MS });
}

/**
 * Nodes that arrived after the first snapshot and now have a size: each is returned once, so the caller sends one
 * `node.place` for it. Nodes present when the tracker first sees the canvas (a project open) are never returned.
 */
export function createPlaceTracker() {
  let initial: Set<string> | null = null;
  const seen = new Set<string>();
  const waiting = new Set<string>();
  return {
    observe(nodes: readonly SizeSource[]): string[] {
      if (initial === null) {
        // The first render has no nodes yet; the snapshot load is the first non-empty set.
        if (nodes.length === 0) return [];
        initial = new Set(nodes.map((n) => n.id));
        return [];
      }
      const out: string[] = [];
      for (const n of nodes) {
        if (initial.has(n.id)) continue;
        if (!waiting.has(n.id) && !seen.has(n.id)) waiting.add(n.id);
        seen.add(n.id);
        if (waiting.has(n.id) && sizeOf(n) !== null) {
          waiting.delete(n.id);
          out.push(n.id);
        }
      }
      return out;
    },
  };
}
