// Migration 0014 (V6-T01): scene.bible_json and scene.plan_json.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0014-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seedOld(): void {
  const old = join(dir, 'migrations-v13');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 14);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.exec(`INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p1','P','p',13,1,77);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S001_a');`);
  db.close();
}

it('adds two nullable scene columns, keeps rows, passes the FK check, and a second open is a no-op', () => {
  seedOld();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT id, bible_json, plan_json FROM scene').all()).toEqual([{ id: 's1', bible_json: null, plan_json: null }]);
    expect(p.sqlite.prepare('SELECT updated_at FROM project').get()).toEqual({ updated_at: 77 });
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
    p.sqlite.prepare("UPDATE scene SET bible_json = '{}'").run();
  } finally {
    p.close();
  }
  const again = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(again.sqlite.prepare('SELECT bible_json FROM scene').get()).toEqual({ bible_json: '{}' });
  } finally {
    again.close();
  }
});
