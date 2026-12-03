// Migration 0005 (S8-T03, DL-70): node_type_check gains `elements`; a project with a `sheet` row still opens.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0005-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const INSERT = "INSERT INTO node (id,type,canvas,ref_id,idem_key,state,created_at,updated_at) VALUES (?,?,'root',NULL,?,'ready',1,1)";

function buildV5(): void {
  const v5 = join(dir, 'migrations-v5');
  mkdirSync(join(v5, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 5);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v5, `${e.tag}.sql`));
  writeFileSync(join(v5, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, v5);
  db.prepare(INSERT).run('n1', 'sheet', 'sheet:old');
  db.close();
}

it('a file with a sheet row still opens and an elements row inserts', () => {
  buildV5();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT id, type FROM node').all()).toEqual([{ id: 'n1', type: 'sheet' }]);
    p.sqlite.prepare(INSERT).run('n2', 'elements', 'elements:root');
    expect(p.sqlite.prepare("SELECT COUNT(*) AS c FROM node WHERE type = 'elements'").get()).toEqual({ c: 1 });
    expect(() => p.sqlite.prepare(INSERT).run('n3', 'bogus', 'x')).toThrow();
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
