// Migration 0026 (E5-T03a): asset.role accepts `waveform`; rows from 0025 survive.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0026-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ins = (db: SqliteDb, id: string, role: string, parent: string | null = null) =>
  db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,created_at) VALUES (?,'text',?,?,'ready','derived',?,1)").run(id, role, `p/${id}`, parent);

it('accepts waveform, still refuses an unknown role, keeps existing rows, FK check clean', () => {
  // Build a database at 0025 (the journal without its last entry), seed rows, then open it with every migration.
  const old = join(dir, 'm25');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, -1);
  expect(journal.entries.at(-1)?.tag).toMatch(/^0026_/);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const root = join(dir, 'film');
  mkdirSync(root);
  const raw = openSqlite(join(root, 'project.db'));
  runMigrations(raw, old);
  ins(raw, 'old1', 'proxy');
  ins(raw, 'old2', 'poster', 'old1');
  expect(() => ins(raw, 'bad0', 'waveform')).toThrow(/CHECK/);
  raw.close();

  const p = openProjectDb(root, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare("SELECT role, parent_asset_id AS parent FROM asset ORDER BY id").all()).toEqual([
      { role: 'proxy', parent: null },
      { role: 'poster', parent: 'old1' },
    ]);
    ins(p.sqlite, 'w1', 'waveform', 'old1');
    expect(() => ins(p.sqlite, 'w2', 'nope')).toThrow(/CHECK/);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
