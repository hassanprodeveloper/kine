// W3, C5: a second press of Generate videos focuses the existing Shots node: the canvas pans to it and selects it.
// The canvas registers how it pans (it owns the React Flow instance); callers only name the node.
import { select } from '../../store';

/** Pans the canvas to the node and marks it selected there. */
export type NodeFocuser = (nodeId: string) => void;

let focuser: NodeFocuser | null = null;

/** The root canvas registers its panner while mounted; the returned function removes it. */
export function registerNodeFocuser(fn: NodeFocuser): () => void {
  focuser = fn;
  return () => {
    if (focuser === fn) focuser = null;
  };
}

/** Selects the node in the store and pans the canvas to it (no pan when no canvas is mounted). */
export function focusNode(nodeId: string): void {
  select({ kind: 'node', id: nodeId });
  focuser?.(nodeId);
}

/** Pans the canvas to the node without touching `ui.selection` (the Element panel's scene rows keep the scene selected). */
export function panToNode(nodeId: string): void {
  focuser?.(nodeId);
}
