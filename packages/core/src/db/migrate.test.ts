import { cpSync, existsSync, writeFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { KineErrorException } from '../errors';
import { backupDb, runMigrations } from './migrate';
import { openSqlite } from './sqlite';

const folder = resolve(__dirname, '../../../../migrations/app');
let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-mig-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('migrates empty -> latest; second run is a no-op', () => {
  const db = openSqlite(join(dir, 'a.db'));
  const r1 = runMigrations(db, folder);
  expect(r1.from).toBe(0);
  expect(r1.to).toBeGreaterThan(0);
  const r2 = runMigrations(db, folder);
  expect(r2).toEqual({ from: r1.to, to: r1.to, readOnly: false });
  db.close();
});

it('backupDb writes <file>.bak-v<N> and keeps the newest 2', () => {
  const file = join(dir, 'p.db');
  const db = openSqlite(file);
  db.exec('CREATE TABLE t(x)');
  for (const v of [1, 2, 3]) backupDb(db, { file, keep: 2, version: v });
  const baks = readdirSync(dir).filter((n) => n.includes('.bak-v')).sort();
  expect(baks).toEqual(['p.db.bak-v2', 'p.db.bak-v3']);
  expect(existsSync(join(dir, 'p.db.bak-v1'))).toBe(false);
  db.close();
});

it('does not back up on a fresh database', () => {
  const file = join(dir, 'f.db');
  const db = openSqlite(file);
  runMigrations(db, folder, { backup: { file, keep: 2 } });
  expect(readdirSync(dir).some((n) => n.includes('.bak-v'))).toBe(false);
  db.close();
});

it('newer-schema database (extra or unknown applied migration) is not migrated: readOnly', () => {
  const db = openSqlite(join(dir, 'n.db'));
  const r1 = runMigrations(db, folder);
  db.prepare('INSERT INTO __drizzle_migrations(hash, created_at) VALUES (?, ?)').run('future-hash', 9e15);
  const r2 = runMigrations(db, folder);
  expect(r2).toEqual({ from: r1.to + 1, to: r1.to + 1, readOnly: true });
  db.close();
});

it('unknown hash with equal count is also readOnly', () => {
  const db = openSqlite(join(dir, 'u.db'));
  const r1 = runMigrations(db, folder);
  db.prepare('UPDATE __drizzle_migrations SET hash = ?').run('other');
  expect(runMigrations(db, folder)).toMatchObject({ from: r1.to, readOnly: true });
  db.close();
});

it('corrupt journal -> KineErrorException internal', () => {
  const f = join(dir, 'mig');
  cpSync(folder, f, { recursive: true });
  writeFileSync(join(f, 'meta', '_journal.json'), '{nope');
  const db = openSqlite(join(dir, 'c.db'));
  try {
    runMigrations(db, f);
    expect.unreachable();
  } catch (e) {
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine.code).toBe('internal');
  }
  db.close();
});
