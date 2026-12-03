// Determinism of the seeded perf project (Task 1.34): the same seed gives the same project.db dump; counts follow 14 §8.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { runSeed } from './seed';

interface Db {
  prepare(sql: string): { get(): { n: number } };
  close(): void;
}
const Database = createRequire(import.meta.url)('better-sqlite3') as new (file: string, o: { readonly: boolean }) => Db;

test('the generator is deterministic and writes the 14 §8 counts', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-seed-'));
  try {
    const a = runSeed(path.join(base, 'a'), 1);
    const b = runSeed(path.join(base, 'b'), 1);
    const c = runSeed(path.join(base, 'c'), 2);
    expect(b.dumpSha256).toBe(a.dumpSha256);
    expect(b.projectId).toBe(a.projectId);
    expect(c.dumpSha256).not.toBe(a.dumpSha256);

    const db = new Database(path.join(a.root, 'project.db'), { readonly: true });
    const n = (sql: string): number => db.prepare(sql).get().n;
    expect(n('SELECT count(*) AS n FROM scene')).toBe(120);
    expect(n('SELECT count(*) AS n FROM shot')).toBe(1500);
    expect(n('SELECT count(*) AS n FROM take')).toBe(4500);
    expect(n('SELECT count(*) AS n FROM attempt')).toBe(9000);
    expect(n("SELECT count(*) AS n FROM node WHERE canvas = 'root'")).toBe(500);
    db.close();
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
