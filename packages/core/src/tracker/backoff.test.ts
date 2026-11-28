// Backoff (07 §7): full jitter random(0, min(60 s, 2 s x 2^n)), Retry-After honored as max(header, formula).
import { describe, expect, it } from 'vitest';
import { backoffCeilingMs, backoffDelayMs } from './backoff';

describe('backoff', () => {
  it('ceiling is min(60 s, 2 s x 2^n)', () => {
    expect([0, 1, 2, 3, 4, 5].map(backoffCeilingMs)).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000]);
    expect(backoffCeilingMs(40)).toBe(60_000);
  });
  it('full jitter spans 0..ceiling', () => {
    expect(backoffDelayMs({ n: 3, random: () => 0 })).toBe(0);
    expect(backoffDelayMs({ n: 3, random: () => 0.5 })).toBe(8_000);
    expect(backoffDelayMs({ n: 3, random: () => 0.999999 })).toBeLessThan(16_000);
  });
  it('Retry-After wins when larger, the formula otherwise', () => {
    expect(backoffDelayMs({ n: 0, random: () => 0.5, retryAfterMs: 30_000 })).toBe(30_000);
    expect(backoffDelayMs({ n: 5, random: () => 0.5, retryAfterMs: 1_000 })).toBe(30_000);
  });
  it('each rate-limited wait is capped at 60 s of jitter however many times it repeats', () => {
    for (let n = 0; n < 100; n++) expect(backoffDelayMs({ n, random: () => 0.9999 })).toBeLessThanOrEqual(60_000);
  });
});
