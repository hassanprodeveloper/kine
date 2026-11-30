import type { KeyboardEvent } from 'react';

/**
 * Enter and Space press an element that has `role="button"`, as a native button does. Keys that bubble up from a
 * control inside it (a real button in a clickable row) are left to that control.
 */
export function pressKey(e: KeyboardEvent<HTMLElement>, press: () => void): void {
  if (e.target !== e.currentTarget) return;
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  press();
}
