import type { ReactNode } from 'react';
import styles from './SectionHeader.module.css';

export interface SectionHeaderProps {
  children: ReactNode;
  /** Small action icons on the right (e.g. `IconButton`s). */
  actions?: ReactNode;
}

export function SectionHeader({ children, actions }: SectionHeaderProps) {
  return (
    <div className={styles['header']}>
      <h3 className={styles['title']}>{children}</h3>
      {actions ? <div className={styles['actions']}>{actions}</div> : null}
    </div>
  );
}
