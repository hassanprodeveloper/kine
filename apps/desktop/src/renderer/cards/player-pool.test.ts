import { describe, expect, it, vi } from 'vitest';
import { createPlayerPool, MAX_PLAYERS } from './player-pool';

describe('player pool', () => {
  it('caps players at 4 and evicts the least recently used one', () => {
    const pool = createPlayerPool();
    expect(MAX_PLAYERS).toBe(4);
    const evicted: string[] = [];
    for (const id of ['a', 'b', 'c', 'd', 'e']) pool.acquire(id, () => evicted.push(id));
    expect(pool.active()).toEqual(['b', 'c', 'd', 'e']);
    expect(evicted).toEqual(['a']);
  });

  it('re-acquiring refreshes recency', () => {
    const pool = createPlayerPool();
    const evicted: string[] = [];
    for (const id of ['a', 'b', 'c', 'd']) pool.acquire(id, () => evicted.push(id));
    pool.acquire('a', () => evicted.push('a'));
    pool.acquire('e', () => evicted.push('e'));
    expect(evicted).toEqual(['b']);
    expect(pool.active()).toEqual(['c', 'd', 'a', 'e']);
  });

  it('release frees a slot without evicting anyone', () => {
    const pool = createPlayerPool(2);
    const onEvict = vi.fn();
    pool.acquire('a', onEvict);
    pool.acquire('b', onEvict);
    pool.release('a');
    pool.release('unknown');
    pool.acquire('c', onEvict);
    expect(onEvict).not.toHaveBeenCalled();
    expect(pool.active()).toEqual(['b', 'c']);
  });
});
