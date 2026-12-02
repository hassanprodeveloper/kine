import { describe, expect, it } from 'vitest';
import { StorageFreeSpaceResultSchema } from './storage';

describe('StorageFreeSpaceResultSchema', () => {
  it('carries the absolute folder that was measured (DL-95 (5))', () => {
    const ok = { path: '/Users/a/Kine Films', freeBytes: 1, totalBytes: 2, writable: true };
    expect(StorageFreeSpaceResultSchema.parse(ok).path).toBe('/Users/a/Kine Films');
    expect(StorageFreeSpaceResultSchema.safeParse({ freeBytes: 1, totalBytes: 2, writable: true }).success).toBe(false);
  });
});
