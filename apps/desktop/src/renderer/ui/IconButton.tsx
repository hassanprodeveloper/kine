import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** A lucide icon element, e.g. `<Plus {...ICON} />`. */
  icon: ReactNode;
  /** Accessible name (`aria-label`). */
  label: string;
}

export function IconButton({ icon, label, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button type={type} className={cx('k-iconbtn', className)} aria-label={label} {...rest}>
      {icon}
    </button>
  );
}
