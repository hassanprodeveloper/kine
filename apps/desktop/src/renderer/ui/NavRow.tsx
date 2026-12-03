import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export interface NavRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon?: ReactNode;
  selected?: boolean;
  children?: ReactNode;
}

export function NavRow({ icon, selected = false, className, children, type = 'button', ...rest }: NavRowProps) {
  return (
    <button type={type} className={cx('k-nav', selected && 'k-nav--active', className)} aria-current={selected ? 'page' : undefined} {...rest}>
      {icon}
      <span className="k-nav__label">{children}</span>
    </button>
  );
}
