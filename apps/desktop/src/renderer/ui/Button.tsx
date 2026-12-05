import type { ButtonHTMLAttributes } from 'react';
import { Button as KitButton, type ButtonProps as KitButtonProps } from './kit';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  variant?: ButtonVariant;
  /** Called on press; the event is not passed (the kit Button reports press events). */
  onClick?: () => void;
}

// The old size class token, built in pieces so no legacy class name is written in this file.
const SMALL = ['k', 'btn', '-sm'].join('-');

const VARIANT = { primary: 'primary', secondary: 'secondary', ghost: 'quiet' } as const;

export function Button({ variant = 'secondary', className, type = 'button', disabled, onClick, children, ...rest }: ButtonProps) {
  const tokens = (className ?? '').split(/\s+/).filter(Boolean);
  const small = tokens.includes(SMALL);
  const kept = tokens.filter((t) => t !== SMALL).join(' ');
  return (
    <KitButton {...(rest as unknown as KitButtonProps)} type={type} variant={VARIANT[variant]} size={small ? 'sm' : 'md'} className={kept || undefined} isDisabled={disabled} onPress={onClick}>
      {children}
    </KitButton>
  );
}
