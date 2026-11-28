// Result URLs live in memory only (07 §9, Q-2-25): keyed by output asset id, dropped at expiry.
import { afterEach, describe, expect, it } from 'vitest';
import { clearResultUrls, getResultUrl, rememberResultUrl, resultUrlCount } from './result-urls';

afterEach(() => clearResultUrls());

describe('result-urls', () => {
  it('returns a remembered URL until it expires, then null and drops it', () => {
    rememberResultUrl('a1', 'https://r.invalid/a.png', 1_000, 0);
    expect(getResultUrl('a1', 999)).toBe('https://r.invalid/a.png');
    expect(getResultUrl('a1', 1_000)).toBeNull();
    expect(resultUrlCount()).toBe(0);
  });
  it('returns null for an unknown asset and replaces an older URL', () => {
    expect(getResultUrl('nope', 0)).toBeNull();
    rememberResultUrl('a1', 'https://r.invalid/1.png', 5_000, 0);
    rememberResultUrl('a1', 'https://r.invalid/2.png', 6_000, 0);
    expect(getResultUrl('a1', 0)).toBe('https://r.invalid/2.png');
  });
  it('an already expired URL is not kept, and remembering prunes other expired entries', () => {
    rememberResultUrl('old', 'https://r.invalid/old.png', 10, 0);
    rememberResultUrl('dead', 'https://r.invalid/dead.png', 5, 100);
    expect(getResultUrl('dead', 0)).toBeNull();
    rememberResultUrl('new', 'https://r.invalid/new.png', 10_000, 1_000); // now = 1,000 prunes `old`
    expect(resultUrlCount()).toBe(1);
  });
  it('defaults to the wall clock', () => {
    rememberResultUrl('a1', 'https://r.invalid/a.png', Date.now() + 60_000);
    expect(getResultUrl('a1')).toBe('https://r.invalid/a.png');
  });
  it('clearResultUrls(projectId) drops only that project\'s URLs', () => {
    rememberResultUrl('a1', 'https://r.invalid/1.png', 9_000, 0, 'p1');
    rememberResultUrl('a2', 'https://r.invalid/2.png', 9_000, 0, 'p2');
    rememberResultUrl('a3', 'https://r.invalid/3.png', 9_000, 0);
    clearResultUrls('p1');
    expect(getResultUrl('a1', 0)).toBeNull();
    expect(getResultUrl('a2', 0)).toBe('https://r.invalid/2.png');
    expect(getResultUrl('a3', 0)).toBe('https://r.invalid/3.png');
    clearResultUrls();
    expect(resultUrlCount()).toBe(0);
  });
});
