import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { query } from './llm-usage-limits';

const ctx = (value: unknown) =>
  ({ client: { id: 'c', permissions: [] }, now: 1, engine: { get: () => ({ usageLimits: () => value }) } as unknown as EngineContext }) as Parameters<typeof query.handle>[0];

describe('llm.usageLimits', () => {
  it('returns the stored reading or null', async () => {
    const l = { backend: 'claude-cli', observedAt: 1, windows: [{ id: 'weekly' as const, usedPercent: 23, resetsAt: null, status: 'warning' as const }] };
    expect(await query.handle(ctx(l), {})).toEqual(l);
    expect(await query.handle(ctx(null), {})).toBeNull();
    expect(query.result.safeParse(l).success).toBe(true);
  });
});
