// Shell for the sheet dialogs: the kit Modal + Dialog (DUX8, G1, M8). The kit gives the overlay, focus trap, Escape and
// focus return; this wrapper keeps the old props so its users stay as they are.
import type { ReactNode } from 'react';
import { Dialog as KitDialog, Heading, Modal } from '../ui/kit';
import styles from './Dialog.module.css';

export interface DialogProps {
  title: string;
  onClose(): void;
  /** Width from the reference when it differs from the default 440 (scene-approve-confirm.html: 460). */
  width?: number | string;
  /** Accepted and ignored: the kit overlay already starts below the title bar (A-U0-T07-1). */
  belowTitleBar?: boolean;
  /** Unsaved input: a click on the backdrop then leaves the dialog open (Cancel and Esc still close it). */
  dirty?: boolean;
  role?: 'dialog' | 'alertdialog';
  children: ReactNode;
}

const CONTROLS = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** G1: focus starts on the first enabled control (Cancel first), set before the kit's own focus-the-dialog fallback. */
function focusFirst(body: HTMLElement | null): void {
  if (body === null) return;
  const first = Array.from(body.querySelectorAll<HTMLElement>(CONTROLS)).find((el) => !el.matches(':disabled'));
  first?.focus();
}

export function Dialog({ title, onClose, width, dirty = false, role = 'dialog', children }: DialogProps) {
  const size = width === undefined ? undefined : { width, maxWidth: width === 'fit-content' ? undefined : width };
  return (
    <Modal isOpen onOpenChange={(open) => { if (!open) onClose(); }} isDirty={dirty} className={`react-aria-Modal ${styles['modal']}`} style={size}>
      <KitDialog role={role} className={`k-dialog ${styles['dialog']}`}>
        <Heading slot="title" className="k-dialog__title">
          {title}
        </Heading>
        <div className={styles['body']} ref={focusFirst}>{children}</div>
      </KitDialog>
    </Modal>
  );
}
