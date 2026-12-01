import { afterEach, describe, expect, it, vi } from 'vitest';
import { setTickerClock, tickerNow, tickerStore } from './ticker';

describe('ticker clock (S4-T09)', () => {
  afterEach(() => setTickerClock(null));

  it('without a fixed clock it reads Date.now()', () => {
    vi.useFakeTimers();
    vi.setSystemTime(123_456);
    expect(tickerNow()).toBe(123_456);
    vi.useRealTimers();
  });

  it('a fixed clock replaces Date.now() until it is cleared', () => {
    setTickerClock(5_000);
    expect(tickerNow()).toBe(5_000);
    expect(tickerStore.getState().now).toBe(5_000);
    setTickerClock(null);
    expect(Math.abs(tickerNow() - Date.now())).toBeLessThan(1000);
  });
});
