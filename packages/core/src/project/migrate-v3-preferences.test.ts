// Migration 0013 (V3-T02, DL-104/DL-111): video_type, preferences, benchmark, style policy and lock columns on `project`.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0013-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seedOld(): void {
  const old = join(dir, 'migrations-v12');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 13);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.exec(`INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p1','P','p',12,1,77);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S001_a');`);
  db.close();
}

it('adds the columns with defaults, keeps rows, passes the FK check, and a second open is a no-op', () => {
  seedOld();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    const row = p.sqlite.prepare('SELECT * FROM project').get() as Record<string, unknown>;
    expect(row).toMatchObject({ id: 'p1', name: 'P', updated_at: 77, video_type: 'custom', preferences_json: '{}', benchmark_json: null, style_policy_json: '{"inAssetImages":true,"inVideoPrompts":true}', style_lock_json: null });
    expect(p.sqlite.prepare('SELECT id FROM scene').all()).toEqual([{ id: 's1' }]);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(() => p.sqlite.prepare("UPDATE project SET video_type = 'ad'").run()).toThrow();
  } finally {
    p.close();
  }
  const again = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(again.sqlite.prepare('SELECT video_type FROM project').get()).toEqual({ video_type: 'custom' });
  } finally {
    again.close();
  }
});
