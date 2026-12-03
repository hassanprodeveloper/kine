import { cloneElement, useId, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useDismiss } from './useDismiss';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  text: string;
  /** Key caps of the shortcut, drawn as k-kbd after the text (Kbd.md). */
  keys?: readonly string[];
  /** A single focusable element; it receives `aria-describedby`. */
  /** Where it opens; `top` opens above the control (DL-87). Default `bottom`. */
  placement?: 'bottom' | 'top';
  /** Inline style for the wrapper span, e.g. `flex: 1` when it sits in a flex row. */
  style?: CSSProperties;
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

/**
 * Shown on hover and keyboard focus of the wrapped control. `k-tooltip` draws it; the module only places it and shows
 * or hides it, unchanged from before the migration (the show delay is unspecified, behavior-and-motion.md §6).
 */
export function Tooltip({ text, keys, placement = 'bottom', style, children }: TooltipProps) {
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false); // pointer or focus is on the control, so the tip may be showing
  const [dismissed, setDismissed] = useState(false); // closed by Escape or an outside pointer-down until the next hover or focus
  useDismiss(wrap, near && !dismissed, () => setDismissed(true));
  const enter = (): void => {
    setNear(true);
    setDismissed(false);
  };
  const leave = (): void => setNear(false);
  return (
    <span ref={wrap} className={styles['wrap']} onMouseEnter={enter} onMouseLeave={leave} onFocus={enter} onBlur={leave} style={style}>
      {cloneElement(children, { 'aria-describedby': children.props['aria-describedby'] === undefined ? id : `${children.props['aria-describedby']} ${id}` })}
      <span role="tooltip" id={id} className={`k-tooltip ${styles['tip']}${placement === 'top' ? ` ${styles['top']}` : ''}`} style={dismissed ? { visibility: 'hidden' } : undefined}>
        {text}
        {keys?.map((k) => (
          <kbd key={k} className="k-kbd">
            {k}
          </kbd>
        ))}
      </span>
    </span>
  );
}
