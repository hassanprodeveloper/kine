import { describe, expect, it } from 'vitest';
import { formatBytes, isLowSpace, storageReady, WARN_FREE_BYTES } from './storage-check';

const d = (o: Partial<{ path: string; freeBytes: number; totalBytes: number; writable: boolean }> = {}) => ({ path: '/Users/hassan/Kine', freeBytes: 412_000_000_000, totalBytes: 500_000_000_000, writable: true, ...o });

describe('storage-check', () => {
  it('formats decimal bytes', () => {
    expect(formatBytes(412_000_000_000)).toBe('412 GB');
    expect(formatBytes(1_500_000)).toBe('1.5 MB');
  });
  it('is ready only when measured and writable', () => {
    expect(storageReady(null)).toBe(false);
    expect(storageReady(d({ writable: false }))).toBe(false);
    expect(storageReady(d())).toBe(true);
  });
  it('warns below 50 GB only', () => {
    expect(isLowSpace(d({ freeBytes: WARN_FREE_BYTES - 1 }))).toBe(true);
    expect(isLowSpace(d({ freeBytes: WARN_FREE_BYTES }))).toBe(false);
    expect(isLowSpace(null)).toBe(false);
  });
});
