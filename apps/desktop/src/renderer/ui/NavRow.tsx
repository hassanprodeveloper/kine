import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Button as KitButton, type ButtonProps as KitButtonProps } from './kit';

export interface NavRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'onClick'> {
  icon?: ReactNode;
  selected?: boolean;
  children?: ReactNode;
  onClick?: () => void;
}

export function NavRow({ icon, selected = false, className, children, type = 'button', disabled, onClick, ...rest }: NavRowProps) {
  return (
    <KitButton {...(rest as unknown as KitButtonProps)} type={type} variant="quiet" className={className || undefined} aria-current={selected ? 'page' : undefined} isDisabled={disabled} onPress={onClick}>
      {icon}
      <span>{children}</span>
    </KitButton>
  );
}
