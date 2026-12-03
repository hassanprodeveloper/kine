import { cpSync, existsSync, writeFileSync, mkdtempSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { openAppDb } from '../app/db';
import { openProjectDb } from '../project/db';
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

// ---- S2-T05a: foreign keys off around migrate(), foreign_key_check, automatic restore ----

function makeFolder(name: string, sqls: string[]): string {
  const f = join(dir, name);
  mkdirSync(join(f, 'meta'), { recursive: true });
  const entries = sqls.map((sql, i) => {
    writeFileSync(join(f, `000${i}_m.sql`), sql);
    return { idx: i, version: '6', when: 1700000000000 + i, tag: `000${i}_m`, breakpoints: true };
  });
  writeFileSync(join(f, 'meta', '_journal.json'), JSON.stringify({ version: '7', dialect: 'sqlite', entries }));
  return f;
}

type Db = ReturnType<typeof openSqlite>;
const BP = '\n--> statement-breakpoint\n';
const M1 = [
  'CREATE TABLE p (id integer PRIMARY KEY NOT NULL, v text)',
  'CREATE TABLE c_no (id integer PRIMARY KEY NOT NULL, p_id integer NOT NULL, FOREIGN KEY (p_id) REFERENCES p(id) ON DELETE no action)',
  'CREATE TABLE c_cas (id integer PRIMARY KEY NOT NULL, p_id integer NOT NULL, FOREIGN KEY (p_id) REFERENCES p(id) ON DELETE cascade)',
].join(BP);
const REBUILD = [
  'CREATE TABLE __new_p (id integer PRIMARY KEY NOT NULL, v text, extra text)',
  'INSERT INTO __new_p (id, v) SELECT id, v FROM p',
  'DROP TABLE p',
  'ALTER TABLE __new_p RENAME TO p',
].join(BP);
const ORPHAN = 'INSERT INTO c_no (id, p_id) VALUES (99, 12345)';

function seed(db: Db): void {
  db.prepare('INSERT INTO p (id, v) VALUES (1, ?), (2, ?)').run('a', 'b');
  db.prepare('INSERT INTO c_no (id, p_id) VALUES (10, 1), (11, 2)').run();
  db.prepare('INSERT INTO c_cas (id, p_id) VALUES (20, 1), (21, 2)').run();
}
const ids = (db: Db, t: string): number[] =>
  (db.prepare(`SELECT id FROM ${t} ORDER BY id`).all() as { id: number }[]).map((r) => r.id);
const fk = (db: Db): number => db.pragma('foreign_keys', { simple: true }) as number;

it('rebuild of a parent table keeps no-action and cascade children; check is empty; pragma restored', () => {
  const file = join(dir, 'r.db');
  const m1 = makeFolder('m1', [M1]);
  const m2 = makeFolder('m2', [M1, REBUILD]);
  const db = openSqlite(file);
  runMigrations(db, m1);
  seed(db);
  expect(runMigrations(db, m2, { backup: { file, keep: 2 } })).toMatchObject({ from: 1, to: 2 });
  expect(ids(db, 'p')).toEqual([1, 2]);
  expect(ids(db, 'c_no')).toEqual([10, 11]);
  expect(ids(db, 'c_cas')).toEqual([20, 21]);
  expect(db.pragma('foreign_key_check')).toEqual([]);
  expect(fk(db)).toBe(1);
  db.close();
});

it('the old behaviour (foreign keys on during migrate) fails or loses cascade children', () => {
  const db = openSqlite(join(dir, 'old.db'));
  runMigrations(db, makeFolder('m1', [M1]));
  seed(db);
  let lost = false;
  try {
    migrate(drizzle(db), { migrationsFolder: makeFolder('m2', [M1, REBUILD]) });
    lost = ids(db, 'c_cas').length < 2;
  } catch {
    lost = true;
  }
  expect(lost).toBe(true);
  db.close();
});

it('violation with from > 0 and backup: restores the file, closes the handle, keeps bak, removes wal/shm', () => {
  const file = join(dir, 'x.db');
  const m2 = makeFolder('m2', [M1, ORPHAN]);
  const db = openSqlite(file);
  runMigrations(db, makeFolder('m1', [M1]));
  seed(db);
  const attempt = (d: Db): unknown => {
    try {
      runMigrations(d, m2, { backup: { file, keep: 2 } });
    } catch (e) {
      return e;
    }
    return undefined;
  };
  const e = attempt(db);
  expect(e).toBeInstanceOf(KineErrorException);
  expect((e as KineErrorException).kine.message).toMatch(/restored from .*x\.db\.bak-v1/);
  expect(db.open).toBe(false);
  expect(existsSync(`${file}-wal`)).toBe(false);
  expect(existsSync(`${file}-shm`)).toBe(false);
  expect(existsSync(`${file}.bak-v1`)).toBe(true);
  const re = openSqlite(file);
  expect(re.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get()).toEqual({ n: 1 });
  expect(ids(re, 'p')).toEqual([1, 2]);
  expect(ids(re, 'c_no')).toEqual([10, 11]);
  expect(ids(re, 'c_cas')).toEqual([20, 21]);
  expect(fk(re)).toBe(1);
  const e2 = attempt(re);
  expect(e2).toBeInstanceOf(KineErrorException);
  expect(re.open).toBe(false);
  const re2 = openSqlite(file);
  expect(re2.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get()).toEqual({ n: 1 });
  expect(ids(re2, 'c_no')).toEqual([10, 11]);
  re2.close();
});

it('violation with from = 0 and backup: file, wal and shm are removed', () => {
  const file = join(dir, 'z.db');
  const db = openSqlite(file);
  const m = makeFolder('m', [M1 + BP + ORPHAN]);
  expect(() => runMigrations(db, m, { backup: { file, keep: 2 } })).toThrow(/new empty database was removed/);
  expect(db.open).toBe(false);
  for (const s of ['', '-wal', '-shm']) expect(existsSync(file + s)).toBe(false);
});

it('violation without backup throws "not restored" and leaves the file; pragma restored', () => {
  const file = join(dir, 'nb.db');
  const db = openSqlite(file);
  const m = makeFolder('m', [M1 + BP + ORPHAN]);
  expect(() => runMigrations(db, m)).toThrow(/not restored/);
  expect(db.open).toBe(true);
  expect(fk(db)).toBe(1);
  db.close();
  expect(existsSync(file)).toBe(true);
});

it('no pending migration does not touch the foreign_keys pragma', () => {
  const db = openSqlite(join(dir, 'np.db'));
  const m = makeFolder('m', [M1]);
  runMigrations(db, m);
  const spy = vi.spyOn(db, 'pragma');
  runMigrations(db, m);
  expect(spy).not.toHaveBeenCalled();
  db.close();
});

it('openProjectDb and openAppDb rethrow the named error on restore without a second-close error', () => {
  const m = makeFolder('m', [M1 + BP + ORPHAN]);
  const root = join(dir, 'proj');
  mkdirSync(root);
  expect(() => openProjectDb(root, { migrationsFolder: m })).toThrow(/new empty database was removed/);
  const paths = { userData: join(dir, 'ud'), migrations: dir } as never;
  expect(() => openAppDb(paths, { migrationsFolder: m })).toThrow(/new empty database was removed/);
});
