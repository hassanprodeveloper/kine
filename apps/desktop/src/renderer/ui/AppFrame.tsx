import type { ReactNode } from 'react';
import styles from './AppFrame.module.css';

export interface AppFrameProps {
  sidebar?: ReactNode;
  topBar?: ReactNode;
  statusBar?: ReactNode;
  children?: ReactNode;
}

export function AppFrame({ sidebar, topBar, statusBar, children }: AppFrameProps) {
  return (
    <div className={styles['frame']}>
      <aside className={styles['sidebar']}>{sidebar}</aside>
      <div className={styles['column']}>
        <header className={styles['topBar']}>{topBar}</header>
        <main className={styles['content']}>{children}</main>
        <footer className={styles['statusBar']}>{statusBar}</footer>
      </div>
    </div>
  );
}
