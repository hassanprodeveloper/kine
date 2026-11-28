import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  /** A lucide icon element at 16 px / stroke 1.5. */
  icon: ReactNode;
  title: string;
  subtitle?: string;
}

export function EmptyState({ icon, title, subtitle }: EmptyStateProps) {
  return (
    <div className={styles['empty']}>
      <div className={styles['circle']}>{icon}</div>
      <h2 className={styles['title']}>{title}</h2>
      {subtitle ? <p className={styles['subtitle']}>{subtitle}</p> : null}
    </div>
  );
}
