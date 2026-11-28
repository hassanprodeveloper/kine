import { describe, expect, it } from 'vitest';
import { shouldHideWindow } from './test-window';

describe('shouldHideWindow', () => {
  it('hides the window in test builds', () => {
    expect(shouldHideWindow(true, {})).toBe(true);
  });
  it('lets KINE_SHOW_WINDOW=1 opt back in', () => {
    expect(shouldHideWindow(true, { KINE_SHOW_WINDOW: '1' })).toBe(false);
  });
  it('only the exact value 1 opts in', () => {
    expect(shouldHideWindow(true, { KINE_SHOW_WINDOW: '0' })).toBe(true);
  });
  it('never hides in release builds, whatever the env says', () => {
    expect(shouldHideWindow(false, {})).toBe(false);
    expect(shouldHideWindow(false, { KINE_SHOW_WINDOW: '1' })).toBe(false);
  });
});
