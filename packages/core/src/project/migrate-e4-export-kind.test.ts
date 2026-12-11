// Migration 0025 (E4-T02): export_job.kind accepts `editor`; rows from 0024 survive.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0025-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ins = (db: SqliteDb, id: string, kind: string) =>
  db.prepare("INSERT INTO export_job (id,kind,params_json,state,progress,tmp_rel_path,created_at,updated_at) VALUES (?,?,'{}','queued',0,'tmp/x',1,1)").run(id, kind);

it('accepts editor, still refuses an unknown kind, keeps existing rows, FK check clean', () => {
  // Build a database at 0024 (the journal without its last entry), seed a row, then open it with every migration.
  const old = join(dir, 'm24');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.startsWith('0025_'));
  expect(at).toBeGreaterThan(0);
  const cut = journal.entries.slice(0, at);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const root = join(dir, 'film');
  mkdirSync(root);
  const raw = openSqlite(join(root, 'project.db'));
  runMigrations(raw, old);
  ins(raw, 'old1', 'clips');
  expect(() => ins(raw, 'bad0', 'editor')).toThrow(/CHECK/);
  raw.close();

  const p = openProjectDb(root, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare("SELECT kind FROM export_job WHERE id = 'old1'").get()).toEqual({ kind: 'clips' });
    ins(p.sqlite, 'e1', 'editor');
    expect(() => ins(p.sqlite, 'e2', 'nope')).toThrow(/CHECK/);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
