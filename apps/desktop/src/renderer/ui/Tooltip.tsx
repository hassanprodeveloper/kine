import { cloneElement, useId, type ReactElement } from 'react';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  text: string;
  /** A single focusable element; it receives `aria-describedby`. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

/** CSS-only tooltip: shown on hover and keyboard focus of the wrapped control. */
export function Tooltip({ text, children }: TooltipProps) {
  const id = useId();
  return (
    <span className={styles['wrap']}>
      {cloneElement(children, { 'aria-describedby': id })}
      <span role="tooltip" id={id} className={styles['tip']}>
        {text}
      </span>
    </span>
  );
}
