// Migration 0024 (FB1-T01a): nullable look.references_json; existing looks keep NULL, data untouched, FK check clean.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';
import { DEFAULT_BRAIN } from '../llm/registry';
import { readBrain } from '../llm/brain/film-brain';
import { buildV3Db } from './__fixtures__/v3-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0024-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seed0023(): void {
  const old = join(dir, 'migrations-v23');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 24);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',23,1,1)").run();
  db.close();
}

it('adds brain_json defaulting to {}, readBrain gives the default, FK check clean', () => {
  seed0023();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT brain_json AS b FROM project').get()).toEqual({ b: '{}' });
    expect(readBrain(p.sqlite)).toEqual(DEFAULT_BRAIN);
    expect(DEFAULT_BRAIN).toEqual({ backend: 'claude-cli', model: 'opus', effort: 'medium' });
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});

it('v3 fixture opens with brain_json present and FK check clean', () => {
  buildV3Db(dir);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect((p.sqlite.prepare('PRAGMA table_info(project)').all() as { name: string }[]).map((c) => c.name)).toContain('brain_json');
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
