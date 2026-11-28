import { cloneElement, useId, type ReactElement } from 'react';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  text: string;
  /** A single focusable element; it receives `aria-describedby`. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

/**
 * Shown on hover and keyboard focus of the wrapped control. `k-tooltip` draws it; the module only places it and shows
 * or hides it, unchanged from before the migration (the show delay is unspecified, behavior-and-motion.md §6).
 */
export function Tooltip({ text, children }: TooltipProps) {
  const id = useId();
  return (
    <span className={styles['wrap']}>
      {cloneElement(children, { 'aria-describedby': id })}
      <span role="tooltip" id={id} className={`k-tooltip ${styles['tip']}`}>
        {text}
      </span>
    </span>
  );
}
