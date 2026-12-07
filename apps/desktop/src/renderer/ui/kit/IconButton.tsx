'use client';
import type {LucideIcon} from 'lucide-react';
import {ICON} from '../icon';
import {Button, type ButtonProps} from './Button';

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'aria-label'> {
  icon: LucideIcon;
  /** Required: an icon-only button has no visible name. */
  'aria-label': string;
}

export function IconButton({icon: Icon, variant = 'quiet', ...props}: IconButtonProps) {
  return (
    <Button {...props} variant={variant} data-icon-only="">
      <Icon size={ICON.size} strokeWidth={ICON.strokeWidth} aria-hidden />
    </Button>
  );
}
