import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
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
  it('omitted path ignores settings.projectsRoot and measures the films root (DL-95)', async () => {
    // The configured root is unreadable (relative); only the films root can succeed.
    const r = await query.handle(ctx('relative/elsewhere', dir), {});
    expect(r.freeBytes).toBeGreaterThan(0);
    await expect(query.handle(ctx(dir, 'relative/nowhere'), {})).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });
  it('returns the folder it measured: the films root when omitted, the given path otherwise, not the parent', async () => {
    const root = join(dir, 'not', 'yet');
    expect((await query.handle(ctx(null, root), {})).path).toBe(root);
    expect((await query.handle(ctx(null, 'relative/nowhere'), { path: dir })).path).toBe(dir);
  });
  it('an explicit path wins', async () => {
    const r = await query.handle(ctx(null, 'relative/nowhere'), { path: dir });
    expect(r.freeBytes).toBeGreaterThan(0);
  });
  it('reports totalBytes >= freeBytes and a result that parses the schema', async () => {
    const r = await query.handle(ctx(null, 'relative/nowhere'), { path: dir });
    expect(r.totalBytes).toBeGreaterThan(0);
    expect(r.totalBytes).toBeGreaterThanOrEqual(r.freeBytes);
    expect(query.result.safeParse(r).success).toBe(true);
  });
  it('writable is true for a writable folder and leaves no probe file behind', async () => {
    const r = await query.handle(ctx(null, 'relative/nowhere'), { path: dir });
    expect(r.writable).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
  });
  it('writable is true for a missing folder under a writable parent, creating nothing', async () => {
    const r = await query.handle(ctx(null, 'relative/nowhere'), { path: join(dir, 'not', 'yet') });
    expect(r.writable).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
    expect(existsSync(join(dir, 'not'))).toBe(false);
  });
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('writable is false for a read-only folder', async () => {
    const ro = join(dir, 'ro');
    mkdirSync(ro);
    chmodSync(ro, 0o555);
    try {
      const r = await query.handle(ctx(null, 'relative/nowhere'), { path: ro });
      expect(r.writable).toBe(false);
      expect(r.freeBytes).toBeGreaterThan(0);
      const missing = await query.handle(ctx(null, 'relative/nowhere'), { path: join(ro, 'child') });
      expect(missing.writable).toBe(false);
    } finally {
      chmodSync(ro, 0o755);
    }
  });
});
