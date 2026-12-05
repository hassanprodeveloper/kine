// V13-T12: the one place overlays (menus, drop-downs, tooltips, popovers, modals) learn about an outside pointer-down
// and Escape. No overlay registers its own document listener for this.
// U0-T07: kit overlays (K/ Modal, Dialog, Popover, Menu, Tooltip) dismiss through React Aria and do not use this.
// It stays, unchanged, for the surfaces not yet on the kit: hand-built menus, tooltips and dialogs, until U1-U8 move them.
import { useEffect, useRef, type RefObject } from 'react';

/** The slice of `document` the helper needs; a test passes a plain EventTarget. */
export interface DismissDoc {
  addEventListener(type: string, fn: (e: never) => void, capture?: boolean): void;
  removeEventListener(type: string, fn: (e: never) => void, capture?: boolean): void;
}
type Inside = { contains(n: unknown): boolean } | null;

/** Listens for a pointer-down outside every root, and for Escape. Returns the remover. */
export function attachDismiss(doc: DismissDoc, roots: () => readonly Inside[], onDismiss: () => void, escape = true): () => void {
  const onDown = (e: { target: unknown }): void => {
    if (!roots().some((r) => r !== null && r.contains(e.target))) onDismiss();
  };
  const onKey = (e: { key: string }): void => {
    if (e.key === 'Escape') onDismiss();
  };
  doc.addEventListener('pointerdown', onDown);
  if (escape) doc.addEventListener('keydown', onKey);
  return () => {
    doc.removeEventListener('pointerdown', onDown);
    if (escape) doc.removeEventListener('keydown', onKey);
  };
}

/**
 * While `active`, a pointer-down outside `root` (and outside every `also` element, e.g. the opener) or Escape calls
 * `onDismiss`. The listener is removed when `active` turns false and on unmount.
 */
export function useDismiss(
  root: RefObject<Element | null>,
  active: boolean,
  onDismiss: () => void,
  opts: { also?: ReadonlyArray<RefObject<Element | null>>; escape?: boolean } = {},
): void {
  const latest = useRef(onDismiss);
  latest.current = onDismiss;
  const also = opts.also;
  const escape = opts.escape ?? true;
  useEffect(() => {
    if (!active) return;
    return attachDismiss(
      document as unknown as DismissDoc,
      () => [root.current, ...(also ?? []).map((r) => r.current)],
      () => latest.current(),
      escape,
    );
  }, [active, root, also, escape]);
}
