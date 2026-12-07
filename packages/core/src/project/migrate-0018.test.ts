// Migration 0018 (V14-T18): nullable look.references_json; existing looks keep NULL, data untouched, FK check clean.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';
import { buildV3Db } from './__fixtures__/v3-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0018-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seed0017(): void {
  const old = join(dir, 'migrations-v17');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 18);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',17,1,1)").run();
  db.exec("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('su','prop','K','k','n')");
  db.exec("INSERT INTO look (id,subject_id,name,slug) VALUES ('lo','su','Day','day')");
  db.close();
}

it('adds a nullable references_json, existing looks stay NULL, FK check clean', () => {
  seed0017();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare("SELECT id, name, references_json FROM look").all()).toEqual([{ id: 'lo', name: 'Day', references_json: null }]);
    p.sqlite.prepare("UPDATE look SET references_json = ? WHERE id = 'lo'").run('["a1"]');
    expect(p.sqlite.prepare('SELECT references_json AS r FROM look').get()).toEqual({ r: '["a1"]' });
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});

it('v3 fixture opens with references_json present and FK check clean', () => {
  buildV3Db(dir);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect((p.sqlite.prepare('PRAGMA table_info(look)').all() as { name: string }[]).map((c) => c.name)).toContain('references_json');
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
