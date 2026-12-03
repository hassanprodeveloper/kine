// C10: nodes are focusable; Enter opens; arrow keys move focus between connected nodes (along the edges).
// Delete with confirmation has no designed dialog copy or deletable-node rule (UNSPECIFIED §8): not bound.
export type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export interface FocusEdge {
  source: string;
  target: string;
}

export interface FocusNode {
  id: string;
  x: number;
  y: number;
}

export function isArrowKey(key: string): key is ArrowKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';
}

/**
 * The node focus moves to, or null. Right follows an edge out, Left follows one in (the nearest by height when
 * several); Up and Down step between nodes that share a neighbour (siblings), the nearest above or below.
 */
export function neighborNode(edges: readonly FocusEdge[], nodes: readonly FocusNode[], from: string, key: ArrowKey): string | null {
  const at = new Map(nodes.map((n) => [n.id, n]));
  const here = at.get(from);
  if (here === undefined) return null;
  const known = (ids: Iterable<string>): FocusNode[] => [...ids].map((i) => at.get(i)).filter((n): n is FocusNode => n !== undefined && n.id !== from);
  const nearestY = (c: FocusNode[]): string | null =>
    c.length === 0 ? null : c.reduce((a, b) => (Math.abs(b.y - here.y) < Math.abs(a.y - here.y) ? b : a)).id;
  if (key === 'ArrowRight') return nearestY(known(edges.filter((e) => e.source === from).map((e) => e.target)));
  if (key === 'ArrowLeft') return nearestY(known(edges.filter((e) => e.target === from).map((e) => e.source)));
  // Siblings: other targets of the sources that feed this node, and other sources into the targets it feeds.
  const parents = new Set(edges.filter((e) => e.target === from).map((e) => e.source));
  const children = new Set(edges.filter((e) => e.source === from).map((e) => e.target));
  const siblings = new Set<string>();
  for (const e of edges) {
    if (parents.has(e.source)) siblings.add(e.target);
    if (children.has(e.target)) siblings.add(e.source);
  }
  const dir = key === 'ArrowDown' ? 1 : -1;
  const c = known(siblings).filter((n) => (n.y - here.y) * dir > 0 || (n.y === here.y && (n.x - here.x) * dir > 0));
  if (c.length === 0) return null;
  return c.reduce((a, b) => (Math.abs(b.y - here.y) < Math.abs(a.y - here.y) ? b : a)).id;
}

/**
 * Enter on a focused node: a Script node presses its Open button; any other node passes Enter to its first focusable
 * part (a card opens its overlay, a Scenes row opens the panel). Returns whether something was opened.
 */
export function openFocusedNode(nodeEl: HTMLElement): boolean {
  const open = [...nodeEl.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === 'Open');
  if (open !== undefined) {
    open.click();
    return true;
  }
  const inner = nodeEl.querySelector<HTMLElement>('[tabindex="0"]');
  if (inner === null) return false;
  inner.focus();
  inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  return true;
}
