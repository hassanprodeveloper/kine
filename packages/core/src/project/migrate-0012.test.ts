// Migration 0012 (V2-T13): stage ledger backfill for films made before the commands wrote it. Insert only.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0012-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('fills the missing script, scene, scenes and shot rows, leaves existing rows, and passes the FK check', () => {
  const v11 = join(dir, 'migrations-v11');
  mkdirSync(join(v11, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 12);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v11, `${e.tag}.sql`));
  writeFileSync(join(v11, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, v11);
  db.exec(`INSERT INTO script_version (id,version,source,rel_path,sha256,created_at,approved_at) VALUES ('v1',1,'pasted','script/v1.md','h',1,2);
    INSERT INTO project (id,name,slug,schema_version,created_at,updated_at,script_locked_version_id) VALUES ('p1','P','p',11,1,77,'v1');
    INSERT INTO scene (id,order_key,folder_name,approved_at) VALUES ('s1','a','S001_a',500), ('s2','b','S002_b',NULL);
    INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,reason,updated_at) VALUES ('keep','p1','scene','s2','scene','needs_review','reopened',9);
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,approved_at) VALUES ('h1','s1','a','Sh001',4,'{}',600), ('h2','s2','a','Sh001',4,'{}',NULL), ('h3','s2','b','Sh002',4,'{}',NULL);
    INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('n1','shots','scene:s2','k1','ready',1,1);
    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c2','n1','shot_video','h2');
    INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('t1','c2',1,'draft','{}','ready',1);`);
  db.close();

  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    const rows = p.sqlite.prepare('SELECT subject_type,subject_id,stage,status,reason,updated_at FROM stage_record ORDER BY subject_type, subject_id, stage').all();
    expect(rows).toEqual([
      { subject_type: 'project', subject_id: 'p1', stage: 'scenes', status: 'draft', reason: null, updated_at: 77 },
      { subject_type: 'project', subject_id: 'p1', stage: 'script', status: 'confirmed', reason: null, updated_at: 77 },
      { subject_type: 'scene', subject_id: 's1', stage: 'scene', status: 'confirmed', reason: null, updated_at: 500 },
      { subject_type: 'scene', subject_id: 's2', stage: 'scene', status: 'needs_review', reason: 'reopened', updated_at: 9 }, // existing row untouched
      { subject_type: 'shot', subject_id: 'h1', stage: 'shot', status: 'confirmed', reason: null, updated_at: 600 },
      { subject_type: 'shot', subject_id: 'h2', stage: 'shot', status: 'awaiting_confirmation', reason: null, updated_at: 77 },
      { subject_type: 'shot', subject_id: 'h3', stage: 'shot', status: 'draft', reason: null, updated_at: 77 },
    ]);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
