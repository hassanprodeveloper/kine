// Migration 0016 (V16-T07): export_job table (DL-101 (3)); existing data untouched.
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
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0016-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seed0015(): void {
  const old = join(dir, 'migrations-v15');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 16);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',15,1,1)").run();
  db.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','S001_a')");
  db.close();
}

const dump = (p: { sqlite: { prepare(s: string): { all(): Record<string, unknown>[] } } }) =>
  JSON.stringify(['scene', 'shot', 'take', 'card'].map((t) => p.sqlite.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()).map((rows) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'sound_json' && k !== 'sequence_id'))))); // sound_json (0020) and sequence_id (0023) are added by later migrations

it('adds an empty export_job table, leaves data unchanged, FK check clean', () => {
  seed0015();
  const before = openSqlite(join(dir, 'project.db'));
  const snap = dump({ sqlite: before });
  before.close();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT COUNT(*) AS n FROM export_job').get()).toEqual({ n: 0 });
    expect(dump(p)).toBe(snap);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
    const ins = p.sqlite.prepare('INSERT INTO export_job (id,kind,params_json,state,progress,tmp_rel_path,created_at,updated_at) VALUES (?,?,?,?,?,?,1,1)');
    ins.run('e1', 'clips', '{}', 'queued', 0, 'tmp/export-e1');
    expect(() => ins.run('e2', 'mov', '{}', 'queued', 0, 't')).toThrow(/CHECK/);
    expect(() => ins.run('e3', 'edl', '{}', 'paused', 0, 't')).toThrow(/CHECK/);
    expect(() => ins.run('e4', 'edl', '{}', 'running', 101, 't')).toThrow(/CHECK/);
    expect(p.sqlite.prepare('SELECT out_dir, out_rel_path, error_json, finished_at FROM export_job').get()).toEqual({ out_dir: null, out_rel_path: null, error_json: null, finished_at: null });
  } finally {
    p.close();
  }
});

it('v3 fixture opens to the latest version with export_job present', () => {
  buildV3Db(dir);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare("SELECT name FROM sqlite_master WHERE name='export_job'").get()).toEqual({ name: 'export_job' });
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
