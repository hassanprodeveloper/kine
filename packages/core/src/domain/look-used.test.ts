// lookUsed is locked-only (A-6, A-35); previewAsset is the DL-89 preview chain, computed apart.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { lookUsed, previewAsset } from './look-used';

let dir: string;
let db: SqliteDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-look-used-'));
  db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, resolve(__dirname, '../../../../migrations/project'));
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','sheet','root','sheet:n','ready','none',1,1);
    INSERT INTO subject (id,kind,name,slug,fields_json,node_id) VALUES ('S','character','S','s','{}','n');`);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const sheet = (lookId: string, assetId: string, at: number): void => {
  db.exec(`INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('${assetId}','image','sheet','a/${assetId}.png','ready','generated',1);
    INSERT OR IGNORE INTO card (id,node_id,kind,look_id) VALUES ('c-${lookId}','n','sheet','${lookId}');
    INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES ('t-${assetId}','c-${lookId}',${at},'standard','{}','ready','${assetId}',${at});`);
};

describe('lookUsed', () => {
  it('is null for a subject whose only look is unlocked, even with a ready sheet', () => {
    db.exec("INSERT INTO look (id,subject_id,name,slug) VALUES ('L1','S','L1','l1');");
    sheet('L1', 'x1', 3);
    expect(lookUsed(db, 'S', null)).toBeNull();
  });
  it('is the first locked look, or the frozen look', () => {
    db.exec("INSERT INTO look (id,subject_id,name,slug) VALUES ('L0','S','L0','l0'); INSERT INTO look (id,subject_id,name,slug,locked_sheet_asset_id) VALUES ('L1','S','L1','l1','a1');");
    expect(lookUsed(db, 'S', null)).toMatchObject({ lookId: 'L1', lockedAssetId: 'a1' });
    expect(lookUsed(db, 'S', 'L0')).toMatchObject({ lookId: 'L0', lockedAssetId: null });
  });
});

describe('previewAsset', () => {
  it('walks locked sheet, the look newest ready sheet, then the subject newest of any look', () => {
    db.exec("INSERT INTO look (id,subject_id,name,slug) VALUES ('L1','S','L1','l1'); INSERT INTO look (id,subject_id,name,slug) VALUES ('L2','S','L2','l2');");
    expect(previewAsset(db, 'S', null)).toBeNull();
    sheet('L2', 'o', 2);
    expect(previewAsset(db, 'S', 'L1')).toEqual({ assetId: 'o', lookId: 'L2' });
    sheet('L1', 'a', 1);
    sheet('L1', 'b', 5);
    expect(previewAsset(db, 'S', 'L1')).toEqual({ assetId: 'b', lookId: 'L1' });
    db.exec("UPDATE look SET locked_sheet_asset_id = 'lk' WHERE id = 'L1'");
    expect(previewAsset(db, 'S', 'L1')).toEqual({ assetId: 'lk', lookId: 'L1' });
  });
});
