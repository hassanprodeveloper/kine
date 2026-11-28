import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** A lucide icon element, e.g. `<Plus size={16} strokeWidth={1.5} />`. */
  icon: ReactNode;
  /** Accessible name (`aria-label`). */
  label: string;
}

export function IconButton({ icon, label, className, type = 'button', ...rest }: IconButtonProps) {
  const cls = [styles['iconButton'], className].filter(Boolean).join(' ');
  return (
    <button type={type} className={cls} aria-label={label} {...rest}>
      {icon}
    </button>
  );
}
