import { describe, expect, it } from 'vitest';
import { orderKeyBetween, orderKeysBetween } from './order-key';

const sorted = (xs: string[]): boolean => xs.every((x, i) => i === 0 || xs[i - 1]! < x);

describe('orderKeyBetween', () => {
  it('returns a key for an empty list and keys above / below an existing one', () => {
    const first = orderKeyBetween(null, null);
    expect(first.length).toBeGreaterThan(0);
    expect(orderKeyBetween(first, null) > first).toBe(true);
    expect(orderKeyBetween(null, first) < first).toBe(true);
  });

  it('stays strictly between two neighbours, also when they are adjacent', () => {
    const a = 'V';
    const b = 'W';
    const m = orderKeyBetween(a, b);
    expect(m > a && m < b).toBe(true);
    const m2 = orderKeyBetween(a, m);
    expect(m2 > a && m2 < m).toBe(true);
  });

  it('keeps ordering through 200 repeated inserts at the same spot', () => {
    let lo = orderKeyBetween(null, null);
    const hi = orderKeyBetween(lo, null);
    for (let i = 0; i < 200; i++) {
      const m = orderKeyBetween(lo, hi);
      expect(m > lo && m < hi).toBe(true);
      lo = m;
    }
  });

  it('never ends in the lowest digit, so there is always room before a key', () => {
    let hi = orderKeyBetween(null, null);
    for (let i = 0; i < 50; i++) {
      hi = orderKeyBetween(null, hi);
      expect(hi.endsWith('0')).toBe(false);
    }
  });

  it('rejects out-of-order bounds', () => {
    expect(() => orderKeyBetween('b', 'a')).toThrow();
    expect(() => orderKeyBetween('a', 'a')).toThrow();
  });
});

describe('orderKeysBetween', () => {
  it('returns n ascending keys, compact for a 120-scene script', () => {
    const keys = orderKeysBetween(null, null, 120);
    expect(keys).toHaveLength(120);
    expect(sorted(keys)).toBe(true);
    expect(new Set(keys).size).toBe(120);
    expect(Math.max(...keys.map((k) => k.length))).toBeLessThanOrEqual(3);
  });

  it('fits n keys between two bounds and handles 0 and 1', () => {
    expect(orderKeysBetween(null, null, 0)).toEqual([]);
    expect(orderKeysBetween(null, null, 1)).toHaveLength(1);
    const keys = orderKeysBetween('V', 'W', 10);
    expect(sorted(['V', ...keys, 'W'])).toBe(true);
  });
});
