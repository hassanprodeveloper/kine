// Migration 0025 (FB2-T02): journal tables and token columns; old llm_run rows keep NULL, FK check clean.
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
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0025-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const NEW_COLS = ['context_mode', 'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_write_tokens'];

function seed0024(): void {
  const old = join(dir, 'migrations-v24');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 25);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',24,1,1)").run();
  db.prepare("INSERT INTO llm_run (id,step,backend,status,started_at) VALUES ('r1','s','claude-cli','succeeded',5)").run();
  db.close();
}

it('a film at 0024 opens; the old run reads NULL in the five new columns; tables exist; FK check clean', () => {
  seed0024();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    const row = p.sqlite.prepare(`SELECT ${NEW_COLS.join(', ')} FROM llm_run WHERE id = 'r1'`).get() as Record<string, unknown>;
    expect(Object.values(row)).toEqual([null, null, null, null, null]);
    const tables = (p.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
    expect(tables).toEqual(expect.arrayContaining(['brain_session', 'brain_turn']));
    expect(() => p.sqlite.prepare("UPDATE llm_run SET context_mode = 'bogus' WHERE id = 'r1'").run()).toThrow();
    expect(() => p.sqlite.prepare("INSERT INTO brain_session (id,backend,native_id,pack_hash,state,created_at) VALUES ('s','b','n','h','bogus',1)").run()).toThrow();
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});

it('v3 fixture opens with the new columns and FK check clean', () => {
  buildV3Db(dir);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    const cols = (p.sqlite.prepare('PRAGMA table_info(llm_run)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(NEW_COLS));
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
