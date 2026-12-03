import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import type { ProjectTx } from '../project/hooks';
import { ensureSheetFolder, nextSheetVersion, sheetFolderRel, sheetRelPath } from './sheet-path';

describe('sheetRelPath (10 §3, Q-2-14)', () => {
  it('builds sheets/{kind}s/{subject}/{look}/sheet_v{NN}.{ext}', () => {
    expect(sheetRelPath({ kind: 'character', subjectSlug: 'ali', lookSlug: 'jacket', version: 3, ext: 'png' })).toBe('sheets/characters/ali/jacket/sheet_v03.png');
    expect(sheetRelPath({ kind: 'prop', subjectSlug: 'lamp', lookSlug: 'default', version: 12, ext: 'webp' })).toBe('sheets/props/lamp/default/sheet_v12.webp');
    expect(sheetRelPath({ kind: 'location', subjectSlug: 'bar', lookSlug: 'default', version: 1, ext: 'jpg' })).toBe('sheets/locations/bar/default/sheet_v01.jpg');
  });
  it('names the look folder', () => {
    expect(sheetFolderRel({ kind: 'character', subjectSlug: 'ali', lookSlug: 'jacket' })).toBe('sheets/characters/ali/jacket');
  });
});

describe('nextSheetVersion and ensureSheetFolder', () => {
  let dir: string;
  let db: SqliteDb;
  let tx: ProjectTx;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'kine-sheetpath-'));
    db = openSqlite(join(dir, 'project.db'));
    runMigrations(db, resolve(__dirname, '../../../../migrations/project'));
    tx = { sqlite: db, orm: undefined as never };
    db.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','sheet','root','sheet:u','ready','none',1,1);
      INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u','character','Ali','ali','n');
      INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u2','character','Bo','bo','n');
      INSERT INTO look (id,subject_id,name,slug) VALUES ('l','u','Jacket','jacket');
      INSERT INTO look (id,subject_id,name,slug) VALUES ('l2','u2','Jacket','jacket');`);
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const asset = (id: string, rel: string, state: string, role = 'sheet') =>
    db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES (?,'image',?,?,?,'generated',1)").run(id, role, rel, state);

  it('is 1 for a look without sheets', () => expect(nextSheetVersion(tx, 'l')).toBe(1));

  it('is 1 + the highest version among the look\'s sheet assets, in any state, ignoring other looks and roles', () => {
    asset('a1', 'sheets/characters/ali/jacket/sheet_v01.png', 'ready');
    asset('a3', 'sheets/characters/ali/jacket/sheet_v03.webp', 'failed');
    asset('b9', 'sheets/characters/bo/jacket/sheet_v09.png', 'ready');
    asset('t', 'sheets/characters/ali/jacket/sheet_v07.png', 'ready', 'take');
    expect(nextSheetVersion(tx, 'l')).toBe(4);
    expect(nextSheetVersion(tx, 'l2')).toBe(10);
  });

  it('rejects an unknown look naming it', () => {
    expect(() => nextSheetVersion(tx, 'zzz')).toThrow(/unknown look zzz/);
  });

  it('creates the look folder (recursive, idempotent) inside the project root only', () => {
    ensureSheetFolder(dir, 'sheets/characters/ali/jacket');
    ensureSheetFolder(dir, 'sheets/characters/ali/jacket');
    expect(existsSync(join(dir, 'sheets/characters/ali/jacket'))).toBe(true);
    expect(() => ensureSheetFolder(dir, '../escape')).toThrow();
  });
});
