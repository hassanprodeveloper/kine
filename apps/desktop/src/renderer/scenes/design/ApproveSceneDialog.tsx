// Approve scene confirmation, `k-dialog` over `k-scrim` (Dialog.md; canvas-nodes.md "Approve scene"; R3, G1, M8).
// Markup, classes and inline styles from reference/scene-approve-confirm.html. Appears instantly (M8).
import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { Icon } from '../../shell/icons';

export interface ApproveSceneDialogProps {
  /** "S05 · Night crossing". */
  heading: string;
  onCancel(): void;
  onConfirm(): void;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ApproveSceneDialog({ heading, onCancel, onConfirm }: ApproveSceneDialogProps) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  // G1: focus moves into the dialog and returns to the opener when it closes.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancel.current?.focus();
    return () => {
      if (opener?.isConnected === true) opener.focus();
    };
  }, []);

  // G1: Esc closes; Tab and Shift+Tab stay inside the dialog.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key !== 'Tab' || box.current === null) return;
    const items = Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items[items.length - 1];
    if (first === undefined || last === undefined) return;
    const at = document.activeElement;
    if (e.shiftKey && (at === first || !box.current.contains(at))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (at === last || !box.current.contains(at))) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="k-scrim" style={{ position: 'absolute', inset: 0 }} onKeyDown={onKeyDown}>
      <div ref={box} className="k-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ width: 460 }}>
        <h2 className="k-dialog__title" id={titleId}>
          Approve {heading}?
        </h2>
        <p className="k-dialog__text">
          Approving locks the scene text, characters, looks and location. You can&apos;t unapprove or edit the scene afterwards. Approving does not
          start any generation.
        </p>
        <div className="k-node__line" style={{ margin: '-8px 0 20px' }}>
          <Icon name="info" size={13} />
          Next: Generate videos opens the Shots node for this scene.
        </div>
        <div className="k-dialog__actions">
          <button ref={cancel} type="button" className="k-btn k-btn--secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="k-btn k-btn--primary" onClick={onConfirm}>
            <Icon name="check" size={15} />
            Approve scene
          </button>
        </div>
      </div>
    </div>
  );
}
