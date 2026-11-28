// Modal shell for the sheet dialogs. Rendered in a portal: a flow node is transformed, so `position: fixed` inside it
// would be relative to the node, not the window.
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './Dialog.module.css';

export interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
}

export function Dialog({ title, onClose, children }: DialogProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className={styles['backdrop']}>
      <div className={styles['dialog']} role="dialog" aria-modal="true" aria-label={title}>
        <h3 className={styles['title']}>{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Body layout pieces shared by the dialogs. */
export const dialogStyles = styles;
