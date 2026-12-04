import { describe, expect, it, vi } from 'vitest';
import { restoreFocus, tabTarget } from './Dialog';

// No DOM in the renderer unit tests (no Electron, no jsdom): the trap's decision is a pure function over the focusable list.
describe('Dialog focus trap', () => {
  const items = ['a', 'b', 'c'];
  it('Tab on the last element wraps to the first', () => expect(tabTarget(items, 'c', false, true)).toBe('a'));
  it('Shift+Tab on the first element wraps to the last', () => expect(tabTarget(items, 'a', true, true)).toBe('c'));
  it('focus outside the dialog is pulled back in', () => {
    expect(tabTarget(items, 'x', false, false)).toBe('a');
    expect(tabTarget(items, 'x', true, false)).toBe('c');
  });
  it('an interior Tab is stepped by the dialog (no wrap)', () => {
    expect(tabTarget(items, 'b', false, true)).toBeNull();
    expect(tabTarget(items, 'b', true, true)).toBeNull();
  });
  it('no focusable element: nothing to move to', () => expect(tabTarget([], null, false, true)).toBeNull());
});

describe('Dialog focus return (A-O3)', () => {
  it('focuses the opener on close; a detached or missing opener is left alone', () => {
    const focus = vi.fn();
    restoreFocus({ isConnected: true, focus });
    expect(focus).toHaveBeenCalledOnce();
    const gone = vi.fn();
    restoreFocus({ isConnected: false, focus: gone });
    restoreFocus(null);
    expect(gone).not.toHaveBeenCalled();
  });
});
