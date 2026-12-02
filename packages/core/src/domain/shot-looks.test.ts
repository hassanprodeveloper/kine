// Shot looks at split time (S4-T07, W2, A-6): the shot's rows equal the scene's looks used.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { writeShotLooks } from './shot-looks';

let dir: string;
let db: SqliteDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-shot-looks-'));
  db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, resolve(__dirname, '../../../../migrations/project'));
  db.exec('PRAGMA foreign_keys = OFF'); // the sheet asset ids below are not real assets
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const subject = (id: string, kind: string, deleted = false) =>
  `INSERT INTO subject (id,kind,name,slug,fields_json,node_id,deleted_at) VALUES ('${id}','${kind}','${id}','${id}','{}','n',${deleted ? 1 : 'NULL'});`;
const look = (id: string, subjectId: string, locked: boolean) =>
  `INSERT INTO look (id,subject_id,name,slug,locked_sheet_asset_id) VALUES ('${id}','${subjectId}','${id}','${id}',${locked ? `'as-${id}'` : 'NULL'});`;
const rows = () => db.prepare('SELECT shot_id, subject_id, look_id FROM shot_look ORDER BY subject_id').all();

function base(): void {
  db.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','sheet','root','sheet:n','ready','none',1,1);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a','sc');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('sh','sc','a','SH01',5,'{}');`);
}

describe('writeShotLooks', () => {
  it('writes the frozen look of an approved scene, not the first locked one', () => {
    base();
    db.exec([subject('A', 'character'), look('A1', 'A', true), look('A2', 'A', true), "INSERT INTO scene_subject (scene_id,subject_id,look_id) VALUES ('sc','A','A2');"].join('\n'));
    expect(writeShotLooks(db, 'sc', 'sh')).toBe(1);
    expect(rows()).toEqual([{ shot_id: 'sh', subject_id: 'A', look_id: 'A2' }]);
  });
  it('uses the first locked look when not frozen, adds the location, skips unlocked and deleted subjects', () => {
    base();
    db.exec(
      [
        subject('A', 'character'), look('A0', 'A', false), look('A1', 'A', true),
        subject('M', 'character'), look('M1', 'M', false),
        subject('D', 'prop', true), look('D1', 'D', true),
        subject('H', 'location'), look('H1', 'H', true),
        "INSERT INTO scene_subject (scene_id,subject_id) VALUES ('sc','A'),('sc','M'),('sc','D');",
        "UPDATE scene SET location_subject_id='H' WHERE id='sc';",
      ].join('\n'),
    );
    writeShotLooks(db, 'sc', 'sh');
    expect(rows()).toEqual([
      { shot_id: 'sh', subject_id: 'A', look_id: 'A1' },
      { shot_id: 'sh', subject_id: 'H', look_id: 'H1' },
    ]);
  });
  it('writes no shot_look row for a subject with only an unlocked ready sheet (A-6, A-35)', () => {
    base();
    db.exec(
      [
        subject('U', 'character'), look('U1', 'U', false),
        "INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('ax','image','sheet','a/x.png','ready','generated',1);",
        "INSERT INTO card (id,node_id,kind,look_id) VALUES ('cx','n','sheet','U1');",
        "INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES ('tx','cx',1,'standard','{}','ready','ax',1);",
        "INSERT INTO scene_subject (scene_id,subject_id) VALUES ('sc','U');",
      ].join('\n'),
    );
    expect(writeShotLooks(db, 'sc', 'sh')).toBe(0);
    expect(rows()).toEqual([]);
  });
  it('is idempotent', () => {
    base();
    db.exec([subject('A', 'character'), look('A1', 'A', true), "INSERT INTO scene_subject (scene_id,subject_id) VALUES ('sc','A');"].join('\n'));
    writeShotLooks(db, 'sc', 'sh');
    expect(writeShotLooks(db, 'sc', 'sh')).toBe(0);
  });
});
