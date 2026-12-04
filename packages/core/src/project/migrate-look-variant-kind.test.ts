// Migration 0019 (V4-T03, DL-V4-T09): nullable look.variant_kind with a CHECK; existing looks stay NULL, other tables untouched, FK check clean, second open a no-op.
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
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0019-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seed0018(): void {
  const old = join(dir, 'migrations-v18');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 19);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',18,1,1)").run();
  db.exec("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('su','prop','K','k','n')");
  db.exec("INSERT INTO look (id,subject_id,name,slug) VALUES ('lo','su','Day','day')");
  db.close();
}

const tables = (p: { sqlite: { prepare(s: string): { all(): unknown[] } } }): string[] =>
  (p.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);

it('adds variant_kind NULL to existing looks, keeps the data, refuses an unknown kind, FK check clean, second open no-op', () => {
  seed0018();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  let before: string[];
  try {
    expect(p.sqlite.prepare('SELECT id, name, variant_kind FROM look').all()).toEqual([{ id: 'lo', name: 'Day', variant_kind: null }]);
    expect(p.sqlite.prepare('SELECT COUNT(*) AS c FROM subject').get()).toEqual({ c: 1 });
    for (const k of ['outfit', 'age', 'condition']) p.sqlite.prepare("UPDATE look SET variant_kind = ? WHERE id = 'lo'").run(k);
    expect(() => p.sqlite.prepare("UPDATE look SET variant_kind = 'mood' WHERE id = 'lo'").run()).toThrow(/CHECK/);
    p.sqlite.prepare("UPDATE look SET variant_kind = NULL WHERE id = 'lo'").run();
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
    before = tables(p);
  } finally {
    p.close();
  }
  const again = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(tables(again)).toEqual(before);
    expect(again.sqlite.prepare('SELECT variant_kind FROM look').all()).toEqual([{ variant_kind: null }]);
  } finally {
    again.close();
  }
});

it('v3 fixture opens with variant_kind present and FK check clean', () => {
  buildV3Db(dir);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect((p.sqlite.prepare('PRAGMA table_info(look)').all() as { name: string }[]).map((c) => c.name)).toContain('variant_kind');
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
