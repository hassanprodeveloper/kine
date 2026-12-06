// One Settings section: a block on the page heading's left edge, no inset and no rule of its own (F2); the k-setup card inside draws the boundary.
import type { ReactNode } from 'react';
import styles from './Settings.module.css';

export function SettingsSection({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className={styles.section} data-settings-section={name}>
      {children}
    </section>
  );
}
