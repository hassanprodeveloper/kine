// Migration 0011 (V2-T02, DL-109): stage_record table, seeded from scenes (approved -> confirmed, else draft).
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0011-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('a v10 project seeds one stage record per scene and passes the FK check', () => {
  const v10 = join(dir, 'migrations-v10');
  mkdirSync(join(v10, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 11);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v10, `${e.tag}.sql`));
  writeFileSync(join(v10, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, v10);
  db.exec(`INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p1','P','p',10,1,77);
    INSERT INTO scene (id,order_key,folder_name,approved_at) VALUES ('s1','a','S001_a',500), ('s2','b','S002_b',NULL)`);
  db.close();

  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    const rows = p.sqlite.prepare('SELECT project_id,subject_type,subject_id,stage,status,updated_at,reopen_count FROM stage_record WHERE stage = \'scene\' ORDER BY subject_id').all();
    expect(rows).toEqual([
      { project_id: 'p1', subject_type: 'scene', subject_id: 's1', stage: 'scene', status: 'confirmed', updated_at: 500, reopen_count: 0 },
      { project_id: 'p1', subject_type: 'scene', subject_id: 's2', stage: 'scene', status: 'draft', updated_at: 77, reopen_count: 0 },
    ]);
    const ins = (st: string, id = 'x') =>
      p.sqlite.prepare(`INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES (?,'p1','shot','sh1','shots',?,1)`).run(id, st);
    expect(() => ins('bogus')).toThrow();
    expect(() => ins('skipped', 'a')).not.toThrow();
    expect(() => ins('draft', 'b')).toThrow(); // unique (subject, stage)
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
