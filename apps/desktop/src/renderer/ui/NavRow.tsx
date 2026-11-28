import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './NavRow.module.css';

export interface NavRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon?: ReactNode;
  selected?: boolean;
  children?: ReactNode;
}

export function NavRow({ icon, selected = false, className, children, type = 'button', ...rest }: NavRowProps) {
  const cls = [styles['row'], selected ? styles['selected'] : undefined, className].filter(Boolean).join(' ');
  return (
    <button type={type} className={cls} aria-current={selected ? 'page' : undefined} {...rest}>
      {icon}
      <span className={styles['label']}>{children}</span>
    </button>
  );
}
