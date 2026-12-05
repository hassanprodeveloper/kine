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
  /** Native tooltip text; React Aria's Button drops it, so it is forwarded here. */
  title?: string;
  'aria-busy'?: boolean | 'true' | 'false';
}

export function Button({variant = 'secondary', size = 'md', className, title, 'aria-busy': ariaBusy, ...props}: ButtonProps) {
  // React Aria's Button drops title and aria-busy; its `render` prop puts them on the DOM button (client and SSR).
  return (
    <RACButton
      {...props}
      render={(domProps) => <button {...domProps} title={title} aria-busy={ariaBusy} />}
      className={typeof className === 'string' ? `react-aria-Button ${className}` : 'react-aria-Button'}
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
