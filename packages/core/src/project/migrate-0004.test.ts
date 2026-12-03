// Migration 0004 (S4-T21, DL-69): script_version_one_approved_uq goes, project.script_current_version_id is added
// and backfilled to the approved (else latest) version; nothing else changes.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0004-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function buildV4(approved: boolean): void {
  const v4 = join(dir, 'migrations-v4');
  mkdirSync(join(v4, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 4);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v4, `${e.tag}.sql`));
  writeFileSync(join(v4, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, v4);
  db.exec(`
    INSERT INTO project (id,name,slug,schema_version,script_locked_version_id,created_at,updated_at) VALUES ('p','n','n',4,${approved ? "'sv1'" : 'NULL'},1,1);
    INSERT INTO script_version (id,version,source,rel_path,sha256,created_at,approved_at) VALUES
      ('sv1',1,'pasted','script/v001.md','x',1,${approved ? 5 : 'NULL'}),
      ('sv2',2,'edited','script/v002.md','x',2,NULL);
  `);
  db.close();
}

it('an existing project with one approved version migrates with that version current and nothing else changed', () => {
  buildV4(true);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT script_current_version_id AS c, script_locked_version_id AS l, name FROM project').all()).toEqual([{ c: 'sv1', l: 'sv1', name: 'n' }]);
    expect(p.sqlite.prepare('SELECT id, version, approved_at FROM script_version ORDER BY version').all()).toEqual([
      { id: 'sv1', version: 1, approved_at: 5 },
      { id: 'sv2', version: 2, approved_at: null },
    ]);
    expect(p.sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'script_version_one_approved_uq'").all()).toEqual([]);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});

it('with nothing approved the latest version becomes current', () => {
  buildV4(false);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT script_current_version_id AS c FROM project').all()).toEqual([{ c: 'sv2' }]);
  } finally {
    p.close();
  }
});
