import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { query } from './storage-free-space';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-free-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function ctx(projectsRootSetting: string | null, defaultRoot: string) {
  const engine = { paths: { projectsRoot: defaultRoot }, get: () => ({ get: () => projectsRootSetting }) } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 1, engine } as Parameters<typeof query.handle>[0];
}

describe('storage.freeSpace', () => {
  it('accepts an omitted path in the schema', () => {
    expect(query.payload.safeParse({}).success).toBe(true);
    expect(query.payload.safeParse({ path: 'relative' }).success).toBe(false);
  });
  it('omitted path measures the default root (nearest existing parent when not created yet)', async () => {
    const r = await query.handle(ctx(null, join(dir, 'not', 'yet')), {});
    expect(r.freeBytes).toBeGreaterThan(0);
  });
  it('omitted path prefers the configured projects root', async () => {
    // The default root is unreadable (relative); only the configured root can succeed.
    const r = await query.handle(ctx(dir, 'relative/nowhere'), {});
    expect(r.freeBytes).toBeGreaterThan(0);
    await expect(query.handle(ctx(null, 'relative/nowhere'), {})).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });
  it('an explicit path wins', async () => {
    const r = await query.handle(ctx(null, 'relative/nowhere'), { path: dir });
    expect(r.freeBytes).toBeGreaterThan(0);
  });
});
