// @vitest-environment jsdom
import { createElement } from 'react';
import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Delayed, LOADING_DELAY_MS, useDelayedFlag } from './useDelayedFlag';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useDelayedFlag', () => {
  it('is false at 199 ms and true at 200 ms', () => {
    const { result } = renderHook(() => useDelayedFlag(true));
    act(() => { vi.advanceTimersByTime(LOADING_DELAY_MS - 1); });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe(true);
  });
  it('turns false at once when on turns false', () => {
    const { result, rerender } = renderHook(({ on }) => useDelayedFlag(on), { initialProps: { on: true } });
    act(() => { vi.advanceTimersByTime(LOADING_DELAY_MS); });
    expect(result.current).toBe(true);
    rerender({ on: false });
    expect(result.current).toBe(false);
  });
  it('a true→false→true flip restarts the 200 ms', () => {
    const { result, rerender } = renderHook(({ on }) => useDelayedFlag(on), { initialProps: { on: true } });
    act(() => { vi.advanceTimersByTime(150); });
    rerender({ on: false });
    rerender({ on: true });
    act(() => { vi.advanceTimersByTime(150); });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(50); });
    expect(result.current).toBe(true);
  });
  it('leaves no timer after unmount', () => {
    const { unmount } = renderHook(() => useDelayedFlag(true));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Delayed', () => {
  it('renders nothing before 200 ms and its children after', () => {
    const { container } = render(createElement(Delayed, null, createElement('p', null, 'Loading…')));
    expect(container.textContent).toBe('');
    act(() => { vi.advanceTimersByTime(LOADING_DELAY_MS); });
    expect(container.textContent).toBe('Loading…');
  });
});
