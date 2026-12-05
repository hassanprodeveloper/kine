import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Button as KitButton, type ButtonProps as KitButtonProps } from './kit';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'onClick'> {
  /** A lucide icon element, e.g. `<Plus {...ICON} />`. */
  icon: ReactNode;
  /** Accessible name (`aria-label`). */
  label: string;
  onClick?: () => void;
}

export function IconButton({ icon, label, className, type = 'button', disabled, onClick, ...rest }: IconButtonProps) {
  return (
    <KitButton {...(rest as unknown as KitButtonProps)} type={type} variant="quiet" data-icon-only="" aria-label={label} className={className || undefined} isDisabled={disabled} onPress={onClick}>
      {icon}
    </KitButton>
  );
}
