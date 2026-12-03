import type { HTMLAttributes } from 'react';
import styles from './Panel.module.css';

export type PanelProps = HTMLAttributes<HTMLDivElement>;

export function Panel({ className, ...rest }: PanelProps) {
  const cls = [styles['panel'], className].filter(Boolean).join(' ');
  return <div className={cls} {...rest} />;
}
