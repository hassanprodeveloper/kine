// readCuts / writeCuts (V7-T02): stored rows in order, the fallback cut from the spec, replace-all.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ShotCut } from '@kine/schema';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { EMPTY_CUT_ACTION, readCuts, writeCuts } from './shot-cuts';

let dir: string;
let db: SqliteDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-shot-cuts-'));
  db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, resolve(__dirname, '../../../../migrations/project'));
  db.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','S001_a')");
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
const shot = (id: string, dur: number, spec: string, override: string | null = null) =>
  db.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?)').run(id, 's', id, id, dur, spec, override);
const cut = (ord: number, startSec: number, endSec: number, action = `a${ord}`): ShotCut => ({ ord, startSec, endSec, framing: null, angle: null, move: null, action, dialogue: null, refs: [] });

describe('readCuts', () => {
  it('is null for an unknown shot', () => expect(readCuts(db, 'nope')).toBeNull());
  it('builds one cut from the spec for a shot without rows', () => {
    shot('x', 4, JSON.stringify({ subjectAction: 'she runs', shotSize: 'CU', cameraAngle: 'low', cameraMovement: 'dolly', references: [{ role: 'style', subjectId: null, lookId: null, assetId: null, purpose: null }] }));
    expect(readCuts(db, 'x')).toEqual([{ ord: 1, startSec: 0, endSec: 4, framing: 'CU', angle: 'low', move: 'dolly', action: 'she runs', dialogue: null, refs: [{ role: 'style', subjectId: null, lookId: null, assetId: null, purpose: null }] }]);
  });
  it('falls back to the prompt override, then to the placeholder action', () => {
    shot('o', 3, '{}', 'from override');
    shot('e', 3, '{not json');
    expect(readCuts(db, 'o')![0]!.action).toBe('from override');
    expect(readCuts(db, 'e')![0]!.action).toBe(EMPTY_CUT_ACTION);
  });
  it('returns stored rows ordered by ord, and writeCuts replaces them all', () => {
    shot('m', 5, '{}');
    writeCuts({ sqlite: db }, 'm', [cut(2, 3, 5), cut(1, 0, 3)]);
    expect(readCuts(db, 'm')!.map((c) => [c.ord, c.startSec, c.endSec])).toEqual([[1, 0, 3], [2, 3, 5]]);
    writeCuts({ sqlite: db }, 'm', [cut(1, 0, 5, 'only')]);
    expect(readCuts(db, 'm')).toEqual([cut(1, 0, 5, 'only')]);
    expect(db.prepare("SELECT id FROM shot_cut WHERE shot_id = 'm'").all()).toEqual([{ id: 'm:1' }]);
  });
  it('shows the placeholder for a stored empty action', () => {
    shot('b', 2, '{}'); // the backfill stores '' for a shot with no prompt
    db.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,refs_json) VALUES ('b:1','b',1,0,2,'','[]')").run();
    expect(readCuts(db, 'b')![0]!.action).toBe(EMPTY_CUT_ACTION);
  });
});
