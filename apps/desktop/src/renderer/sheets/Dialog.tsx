// Modal shell for the sheet dialogs: `k-scrim` + `k-dialog` (Dialog.md, reference/scene-approve-confirm.html).
// Rendered in a portal: a flow node is transformed, so `position: fixed` inside it would be relative to the node.
// G1: Tab and Shift+Tab stay inside the dialog, Esc closes it, and focus returns to the opener. No open animation (M8).
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDismiss } from '../ui/useDismiss';
import styles from './Dialog.module.css';

export interface DialogProps {
  title: string;
  onClose(): void;
  /** Width from the reference when it differs from `.k-dialog`'s (scene-approve-confirm.html: 460). */
  width?: number | string;
  /** The scrim covers only the area between the title bar and the status bar (providers-add-dialog.html). */
  belowTitleBar?: boolean;
  /** Unsaved input: a click on the backdrop then leaves the dialog open (Cancel and Esc still close it). */
  dirty?: boolean;
  children: ReactNode;
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** The enabled, rendered focusable elements inside `root`, in DOM order. */
function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.matches(':disabled') && el.getClientRects().length > 0,
  );
}

/** Where Tab or Shift+Tab goes inside a dialog: the element to focus, or null to let the browser move focus (it stays inside). */
export function tabTarget<T>(items: readonly T[], active: unknown, shift: boolean, inside: boolean): T | null {
  const first = items[0];
  const last = items[items.length - 1];
  if (first === undefined || last === undefined) return null;
  if (shift && (active === first || !inside)) return last;
  if (!shift && (active === last || !inside)) return first;
  return null;
}

/** Gives focus back to the element that had it when the dialog opened, if it is still in the document. */
export function restoreFocus(opener: { isConnected: boolean; focus(): void } | null): void {
  if (opener !== null && opener.isConnected) opener.focus();
}

export function Dialog({ title, onClose, width, belowTitleBar = false, dirty = false, children }: DialogProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // A click on the backdrop (outside the dialog) closes it unless the dialog holds unsaved input. Esc is handled below.
  useDismiss(ref, !dirty, () => close.current(), { escape: false });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    if (dialog !== null && !dialog.contains(document.activeElement)) (focusables(dialog)[0] ?? dialog).focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        close.current();
        return;
      }
      if (e.key !== 'Tab' || dialog === null) return;
      const items = focusables(dialog);
      e.preventDefault();
      const target = tabTarget(items, document.activeElement, e.shiftKey, dialog.contains(document.activeElement));
      if (items.length === 0) dialog.focus();
      else if (target !== null) target.focus();
      else {
        // Interior move: step by hand so Tab can never leave through a non-listed element.
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[Math.min(items.length - 1, Math.max(0, i + (e.shiftKey ? -1 : 1)))]?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      restoreFocus(opener);
    };
  }, []);

  return createPortal(
    <div className="k-scrim" style={{ position: 'fixed', inset: belowTitleBar ? 'var(--layout-titlebar) 0 var(--layout-statusbar)' : 0, zIndex: 'var(--z-modal)' }}>
      <div ref={ref} className={`k-dialog ${styles['dialog']}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} style={width === undefined ? undefined : { width }}>
        <h2 className="k-dialog__title" id={titleId}>
          {title}
        </h2>
        <div className={styles['body']}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
