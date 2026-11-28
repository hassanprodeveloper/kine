import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

// Button.md: ghost is the default k-btn with no modifier.
const VARIANT: Record<ButtonVariant, string | undefined> = {
  primary: 'k-btn--primary',
  secondary: 'k-btn--secondary',
  ghost: undefined,
};

export function Button({ variant = 'secondary', className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={cx('k-btn', VARIANT[variant], className)} {...rest} />;
}
