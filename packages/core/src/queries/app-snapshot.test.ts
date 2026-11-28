import { describe, expect, it } from 'vitest';
import { AppSnapshotResultSchema } from '@kine/schema';
import { query } from './app-snapshot';

describe('app.snapshot query def', () => {
  it('is an app-stream query with the contract result schema', () => {
    expect(query.type).toBe('app.snapshot');
    expect(query.stream).toBe('app');
    expect(query.result).toBe(AppSnapshotResultSchema);
  });
});
