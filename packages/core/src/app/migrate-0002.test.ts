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
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-a0002-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const paths = (userData: string) => ({ userData, projectsRoot: userData, resources: userData, temp: userData, migrations: MIGRATIONS });

function buildV2(userData: string): void {
  const v2 = join(dir, 'migrations-v2');
  mkdirSync(join(v2, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(APP, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 2);
  for (const e of cut) copyFileSync(join(APP, `${e.tag}.sql`), join(v2, `${e.tag}.sql`));
  writeFileSync(join(v2, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  mkdirSync(userData, { recursive: true });
  const db = openSqlite(join(userData, 'app.db'));
  runMigrations(db, v2);
  db.exec(`INSERT INTO projects (id,name,abs_path,missing) VALUES ('p1','One','/a/one',0); INSERT INTO settings (key,value_json) VALUES ('k','1');`);
  db.close();
}

it('migration 0002 adds provider_settings and keeps existing rows', () => {
  const userData = join(dir, 'ud');
  buildV2(userData);
  const app = openAppDb(paths(userData));
  try {
    expect(app.sqlite.prepare('SELECT id FROM projects').all()).toEqual([{ id: 'p1' }]);
    expect(app.sqlite.prepare('SELECT key FROM settings').all()).toEqual([{ key: 'k' }]);
    app.sqlite.prepare("INSERT INTO provider_settings (provider,family) VALUES ('byteplus','seedance')").run();
    expect(app.sqlite.prepare('SELECT concurrency, account_tier, enabled FROM provider_settings').all()).toEqual([{ concurrency: null, account_tier: null, enabled: 1 }]);
    expect(() => app.sqlite.prepare("INSERT INTO provider_settings (provider,family) VALUES ('byteplus','seedance')").run()).toThrow();
    expect(app.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    app.close();
  }
});

it('contains no DROP TABLE', () => {
  const f = readdirSync(APP).find((n) => n.startsWith('0002_') && n.endsWith('.sql'))!;
  expect(readFileSync(join(APP, f), 'utf8')).not.toMatch(/DROP TABLE/);
});

const REAL = join(homedir(), 'Library', 'Application Support', 'Kine', 'app.db');
it.skipIf(!existsSync(REAL))('migrates a temp COPY of the real app.db and the foreign key check is clean', () => {
  const userData = join(dir, 'real');
  mkdirSync(userData, { recursive: true });
  copyFileSync(REAL, join(userData, 'app.db'));
  const app = openAppDb(paths(userData));
  try {
    expect(app.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    app.close();
  }
});
