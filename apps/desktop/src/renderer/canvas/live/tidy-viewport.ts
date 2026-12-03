// DL-92: where the view goes after Tidy up. Centre on the selection's node at a readable zoom (>= 70 %, capped at the
// canvas max); nothing selected -> the first pipeline node present.
export const TIDY_MIN_ZOOM = 0.7;

export interface TidyNode {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TidySelection {
  kind: 'node' | 'scene' | 'card' | 'element';
  id: string;
}

export interface TidyViewportInput {
  selection: TidySelection | null;
  nodes: readonly TidyNode[];
  zoom: number;
  maxZoom: number;
  /** The node holding a card (the card's `node_id`). */
  cardNodeId?: (cardId: string) => string | undefined;
}

const FIRST_PIPELINE = ['idea', 'script', 'elements', 'scenes', 'shots', 'film', 'editor'];

export function tidyViewport(i: TidyViewportInput): { x: number; y: number; zoom: number } | null {
  const byType = (t: string): TidyNode | undefined => i.nodes.find((n) => n.type === t);
  const byId = (id: string | undefined): TidyNode | undefined => i.nodes.find((n) => n.id === id);
  const s = i.selection;
  let target: TidyNode | undefined;
  if (s !== null) {
    if (s.kind === 'node') target = byId(s.id);
    else if (s.kind === 'card') target = byId(i.cardNodeId?.(s.id));
    else if (s.kind === 'scene') target = byType('scenes');
    else target = byType('elements');
  }
  if (target === undefined) {
    for (const t of FIRST_PIPELINE) {
      target = byType(t);
      if (target !== undefined) break;
    }
  }
  target ??= i.nodes[0];
  if (target === undefined) return null;
  return { x: target.x + target.w / 2, y: target.y + target.h / 2, zoom: Math.min(Math.max(i.zoom, TIDY_MIN_ZOOM), i.maxZoom) };
}

/**
 * The root nodes Tidy up can aim at: stored positions joined to a size. After `canvas.arrange` the flow nodes are rebuilt
 * from the store and are unmeasured for a few frames (`now` has null), so the sizes taken at the click (`before`) fill
 * in; without them the list was empty and no move happened (S14-T10).
 */
export function tidyNodes(
  stored: Readonly<Record<string, { type: string; x: number; y: number; canvas?: string }>>,
  now: ReadonlyMap<string, { w: number; h: number } | null>,
  before: ReadonlyMap<string, { w: number; h: number } | null>,
): TidyNode[] {
  return Object.entries(stored).flatMap(([id, n]) => {
    const sz = now.get(id) ?? before.get(id);
    return sz && n.canvas === 'root' ? [{ id, type: n.type, x: n.x, y: n.y, w: sz.w, h: sz.h }] : [];
  });
}
