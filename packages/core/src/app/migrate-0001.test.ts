import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openAppDb } from './db';

const MIGRATIONS = resolve(__dirname, '../../../../migrations');
const APP = join(MIGRATIONS, 'app');
let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-a0001-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const paths = (userData: string) => ({ userData, projectsRoot: userData, resources: userData, temp: userData, migrations: MIGRATIONS });

function buildV1(userData: string): void {
  const v1 = join(dir, 'migrations-v1');
  mkdirSync(join(v1, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(APP, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 1);
  for (const e of cut) copyFileSync(join(APP, `${e.tag}.sql`), join(v1, `${e.tag}.sql`));
  writeFileSync(join(v1, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  mkdirSync(userData, { recursive: true });
  const db = openSqlite(join(userData, 'app.db'));
  runMigrations(db, v1);
  db.exec(`INSERT INTO projects (id,name,abs_path,missing) VALUES ('p1','One','/a/one',0), ('p2','Two','/a/two',1);`);
  db.close();
}

it('migration 0001 from a seeded v1 app.db keeps every project with kind = project', () => {
  const userData = join(dir, 'ud');
  buildV1(userData);
  const app = openAppDb(paths(userData));
  try {
    expect(app.sqlite.prepare('SELECT id, name, abs_path, missing, kind FROM projects ORDER BY id').all()).toEqual([
      { id: 'p1', name: 'One', abs_path: '/a/one', missing: 0, kind: 'project' },
      { id: 'p2', name: 'Two', abs_path: '/a/two', missing: 1, kind: 'project' },
    ]);
    expect(app.sqlite.prepare('SELECT * FROM __drizzle_migrations').all()).toHaveLength(4);
    expect(() => app.sqlite.prepare("INSERT INTO projects (id,name,abs_path,kind) VALUES ('s','Studio','/s','studio')").run()).not.toThrow();
  } finally {
    app.close();
  }
  expect(existsSync(join(userData, 'app.db.bak-v1'))).toBe(true);
});

it('contains no DROP TABLE', () => {
  const f = readdirSync(APP).find((n) => n.startsWith('0001_') && n.endsWith('.sql'))!;
  expect(readFileSync(join(APP, f), 'utf8')).not.toMatch(/DROP TABLE/);
});

const REAL = join(homedir(), 'Library', 'Application Support', 'Kine', 'app.db');
it.skipIf(!existsSync(REAL))('migrates a temp COPY of the real app.db and the foreign key check is clean', () => {
  const userData = join(dir, 'real');
  mkdirSync(userData, { recursive: true });
  copyFileSync(REAL, join(userData, 'app.db'));
  if (existsSync(`${REAL}-wal`)) copyFileSync(`${REAL}-wal`, join(userData, 'app.db-wal'));
  const app = openAppDb(paths(userData));
  try {
    expect(app.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    app.close();
  }
});
