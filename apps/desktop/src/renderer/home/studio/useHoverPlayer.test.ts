import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOVER_DELAY_MS, createHoverProxy } from '../../cards/GenerationCard';
import { createPlayerPool } from '../../cards/player-pool';

describe('Home hover player (H10)', () => {
  afterEach(() => vi.useRealTimers());
  it('caps at four players, evicting the oldest, and leaving stops', () => {
    vi.useFakeTimers();
    const pool = createPlayerPool();
    const on: Record<string, boolean> = {};
    const proxies = [0, 1, 2, 3, 4].map((i) => createHoverProxy(`c${i}`, (v) => (on[`c${i}`] = v), pool));
    for (const p of proxies) {
      p.enter(true);
      vi.advanceTimersByTime(HOVER_DELAY_MS);
    }
    expect(pool.active()).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(on['c0']).toBe(false);
    proxies[1]!.leave();
    expect(on['c1']).toBe(false);
    expect(pool.active()).toEqual(['c2', 'c3', 'c4']);
  });
});
