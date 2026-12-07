// `cards` contributor (W23, C11): `waitingOn` names the previous shot a chained card waits for.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { snapshotSectionSchemas } from '@kine/schema';
import { runMigrations } from '../../db/migrate';
import { openSqlite, type SqliteDb } from '../../db/sqlite';
import type { ProjectDb } from '../../project/db';
import { contributor as cards } from './cards';

let dir: string;
let sqlite: SqliteDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-snap-wait-'));
  sqlite = openSqlite(join(dir, 'project.db'));
  runMigrations(sqlite, resolve(__dirname, '../../../../../migrations/project'));
});
afterEach(() => {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('cards snapshot waitingOn (W23)', () => {
  it('names the previous shot while it is not approved, and null after approval', () => {
    sqlite.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','scene:s','k','ready','none',1,1);
      INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','s');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,chain_prev) VALUES ('h1','s','a','SH01',5,'{}',0),('h2','s','b','SH02',5,'{}',1);
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n','shot_video','h1'),('c2','n','shot_video','h2');`);
    const read = () => snapshotSectionSchemas['cards']!.parse(cards.read({ sqlite } as unknown as ProjectDb)) as { id: string; waitingOn: string | null }[];
    expect(read().map((c) => [c.id, c.waitingOn])).toEqual([['c1', null], ['c2', 'SH01']]);
    sqlite.exec("UPDATE shot SET status = 'approved' WHERE id = 'h1'");
    expect(read().map((c) => [c.id, c.waitingOn])).toEqual([['c1', null], ['c2', null]]);
  });

  it('lists keyframe cards of a shot with their kind (V14-T01)', () => {
    sqlite.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','scene:s','k','ready','none',1,1);
      INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','s');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h1','s','a','SH01',5,'{}');
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n','shot_video','h1'),('ck','n','keyframe_start','h1');`);
    const rows = snapshotSectionSchemas['cards']!.parse(cards.read({ sqlite } as unknown as ProjectDb)) as { id: string; kind: string; shot_id: string }[];
    expect(rows.map((c) => [c.id, c.kind, c.shot_id]).sort()).toEqual([['c1', 'shot_video', 'h1'], ['ck', 'keyframe_start', 'h1']]);
  });
});

describe('cards snapshot modelHealth (V14-T11)', () => {
  it('flags a shot model missing from the catalogue as removed and omits the flag without a model', () => {
    sqlite.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','scene:s','k','ready','none',1,1);
      INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','s');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,model_id) VALUES ('h1','s','a','SH01',5,'{}','seedance-0.1'),('h2','s','b','SH02',5,'{}',NULL);
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n','shot_video','h1'),('c2','n','shot_video','h2');`);
    const rows = snapshotSectionSchemas['cards']!.parse(cards.read({ sqlite } as unknown as ProjectDb)) as { id: string; modelHealth?: string; replacementModelId?: string }[];
    expect(rows.find((c) => c.id === 'c1')).toMatchObject({ modelHealth: 'removed' });
    expect(rows.find((c) => c.id === 'c2')?.modelHealth).toBeUndefined();
  });
});
