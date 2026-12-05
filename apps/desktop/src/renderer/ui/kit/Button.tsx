'use client';
import {
  Button as RACButton,
  type ButtonProps as RACButtonProps
} from 'react-aria-components/Button';
import {composeRenderProps} from 'react-aria-components/composeRenderProps';
import {ProgressCircle} from './ProgressCircle';
import './Button.css';

export interface ButtonProps extends RACButtonProps {
  /**
   * The visual style of the button. A forgotten variant is `secondary`, never a second primary.
   *
   * @default 'secondary'
   */
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  /** @default 'md' */
  size?: 'sm' | 'md';
}

export function Button({variant = 'secondary', size = 'md', ...props}: ButtonProps) {
  return (
    <RACButton
      {...props}
      className="react-aria-Button"
      data-variant={variant}
      data-size={size}>
      {composeRenderProps(props.children, (children, {isPending}) => (
        <>
          {!isPending && children}
          {isPending && <ProgressCircle aria-label="Saving..." isIndeterminate />}
        </>
      ))}
    </RACButton>
  );
}
