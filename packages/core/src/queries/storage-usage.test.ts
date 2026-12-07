import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { query } from './storage-usage';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-su-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const ctx = (open: unknown) =>
  ({ client: { id: 'c', permissions: [] }, now: 1, engine: { get: () => ({ current: () => open }) } as unknown as EngineContext }) as Parameters<typeof query.handle>[0];

describe('storage.usage', () => {
  it('measures the open project folder', () => {
    writeFileSync(join(dir, 'project.db.bak-v2'), Buffer.alloc(42));
    expect(query.handle(ctx({ root: dir }), { projectId: 'p' })).toMatchObject({ categories: { backups: 42 }, totalBytes: 42 });
  });
  it('refuses a film that is not open', () => {
    expect(() => query.handle(ctx(undefined), { projectId: 'p' })).toThrow();
  });
});
