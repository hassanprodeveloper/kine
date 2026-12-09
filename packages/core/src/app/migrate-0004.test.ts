import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openAppDb } from './db';

const MIGRATIONS = resolve(__dirname, '../../../../migrations');
const APP = join(MIGRATIONS, 'app');
let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-a0004-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const paths = (userData: string) => ({ userData, projectsRoot: userData, resources: userData, temp: userData, migrations: MIGRATIONS });

function buildV4(userData: string): void {
  const v4 = join(dir, 'migrations-v4');
  mkdirSync(join(v4, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(APP, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 4);
  for (const e of cut) copyFileSync(join(APP, `${e.tag}.sql`), join(v4, `${e.tag}.sql`));
  writeFileSync(join(v4, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  mkdirSync(userData, { recursive: true });
  const db = openSqlite(join(userData, 'app.db'));
  runMigrations(db, v4);
  db.exec(`INSERT INTO projects (id,name,abs_path,missing) VALUES ('p1','One','/a/one',0); INSERT INTO settings (key,value_json) VALUES ('k','1'); INSERT INTO model_lesson (id,model_id,text,source_project_id,source_lesson_id,created_at,updated_at) VALUES ('M1','m','t','p1','L1',1,1);`);
  db.close();
}

it('migration 0004 adds skill_index and changes nothing else', () => {
  const userData = join(dir, 'ud');
  buildV4(userData);
  const app = openAppDb(paths(userData));
  try {
    expect(app.sqlite.prepare('SELECT id FROM projects').all()).toEqual([{ id: 'p1' }]);
    expect(app.sqlite.prepare('SELECT key FROM settings').all()).toEqual([{ key: 'k' }]);
    expect(app.sqlite.prepare('SELECT id FROM model_lesson').all()).toEqual([{ id: 'M1' }]);
    const cols = (app.sqlite.prepare('PRAGMA table_info(skill_index)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(['id', 'source', 'plugin_name', 'name', 'description', 'path', 'sha256', 'mtime', 'relevance', 'reason', 'triaged_sha', 'override', 'triaged_at']);
    app.sqlite.prepare("INSERT INTO skill_index (id,source,name,description,path,sha256,mtime) VALUES ('a','claude-code','n','d','/p','h','t')").run();
    expect(app.sqlite.prepare('SELECT relevance, override FROM skill_index').all()).toEqual([{ relevance: 'pending', override: null }]);
    expect(() => app.sqlite.prepare("UPDATE skill_index SET relevance='x'").run()).toThrow();
    expect(() => app.sqlite.prepare("UPDATE skill_index SET override='x'").run()).toThrow();
    expect(app.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    app.close();
  }
});

it('contains no DROP TABLE', () => {
  const f = readdirSync(APP).find((n) => n.startsWith('0004_') && n.endsWith('.sql'))!;
  expect(readFileSync(join(APP, f), 'utf8')).not.toMatch(/DROP TABLE/);
});
