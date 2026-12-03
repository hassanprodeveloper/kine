// `shotLooks` contributor (S4-T07, W2): shot_look rows, without soft-deleted subjects.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { snapshotSectionSchemas } from '@kine/schema';
import { runMigrations } from '../../db/migrate';
import { openSqlite, type SqliteDb } from '../../db/sqlite';
import type { ProjectDb } from '../../project/db';
import { contributor } from './shot-looks';

let dir: string;
let sqlite: SqliteDb;
let db: ProjectDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-snap-shotlooks-'));
  sqlite = openSqlite(join(dir, 'project.db'));
  runMigrations(sqlite, resolve(__dirname, '../../../../../migrations/project'));
  sqlite.exec('PRAGMA foreign_keys = OFF');
  db = { sqlite } as unknown as ProjectDb;
});
afterEach(() => {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('shotLooks snapshot contributor', () => {
  it('is registered, empty on a new project, and skips rows of deleted subjects', () => {
    expect(contributor.key).toBe('shotLooks');
    expect(snapshotSectionSchemas['shotLooks']).toBeDefined();
    expect(contributor.read(db)).toEqual([]);
    sqlite.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','sheet','root','sheet:n','ready','none',1,1);
      INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a','sc');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('sh','sc','a','SH01',5,'{}');
      INSERT INTO subject (id,kind,name,slug,fields_json,node_id) VALUES ('A','character','A','a','{}','n');
      INSERT INTO subject (id,kind,name,slug,fields_json,node_id,deleted_at) VALUES ('D','prop','D','d','{}','n',1);
      INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('sh','A','A1'),('sh','D','D1');`);
    const rows = contributor.read(db);
    expect(rows).toEqual([{ id: 'sh:A', shot_id: 'sh', subject_id: 'A', look_id: 'A1' }]);
    expect(snapshotSectionSchemas['shotLooks']!.parse(rows)).toEqual(rows);
  });
});
