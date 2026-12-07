// Shot `shot` stage derived from takes (V2-T13, ST-05, ST-08): each status, the needs_review rule and the no-shot card.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openProjectDb, type ProjectDb } from '../project/db';
import { REAL_PROJECT_MIGRATIONS } from '../project/__fixtures__/v2-db';
import { moveStage } from './repo';
import { syncShotStage } from './shot-stage';

let dir: string;
let db: ProjectDb;
const emitted: unknown[] = [];
const env = { projectId: 'p1', now: 10, emit: (i: unknown) => void emitted.push(i) };
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-shotstage-'));
  db = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  emitted.length = 0;
  db.sqlite.pragma('foreign_keys = OFF');
  db.sqlite.exec(`INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p1','P','p',12,1,1);
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h1','s1','a','Sh001',4,'{}');
    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','h1'), ('c0','n1','shot_video',NULL)`);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
const take = (status: string, deleted = false) =>
  db.sqlite.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,created_at,deleted_at) VALUES (?,'c1',?,'draft','{}',?,1,?)").run(`t${++n}`, n, status, deleted ? 1 : null);
const sync = (cause: 'start' | 'finish' | 'approve') => syncShotStage(db, env as never, 'h1', cause);
const stage = () => (db.sqlite.prepare("SELECT status FROM stage_record WHERE subject_id='h1' AND stage='shot'").get() as { status: string } | undefined)?.status;

it('no takes -> draft', () => {
  sync('start');
  expect(stage()).toBe('draft');
});
it.each(['waiting', 'submitting', 'generating', 'downloading', 'paused'])('a %s take -> generating', (s) => {
  take('ready');
  take(s);
  sync('start');
  expect(stage()).toBe('generating');
});
it('a ready take -> awaiting_confirmation, even after an older failure', () => {
  take('failed');
  take('ready');
  sync('finish');
  expect(stage()).toBe('awaiting_confirmation');
});
it.each(['failed', 'lost', 'unknown'])('newest take %s and none ready -> failed', (s) => {
  take('failed');
  take(s);
  sync('finish');
  expect(stage()).toBe('failed');
});
it('a deleted take does not count', () => {
  take('generating', true);
  sync('start');
  expect(stage()).toBe('draft');
});
it('shot.approved_at -> confirmed, even while a take runs', () => {
  take('generating');
  db.sqlite.prepare('UPDATE shot SET approved_at = 5 WHERE id = ?').run('h1');
  sync('approve');
  expect(stage()).toBe('confirmed');
});
it('needs_review moves only on start or approve, not on finish', () => {
  moveStage(db.orm, env as never, { subjectType: 'shot', subjectId: 'h1', stage: 'shot', status: 'needs_review', reason: 'reopened', eventReason: 'reopened' });
  take('ready');
  sync('finish');
  expect(stage()).toBe('needs_review');
  sync('start');
  expect(stage()).toBe('awaiting_confirmation');
});
it('a card without a shot, or an unknown shot, is a no-op', () => {
  syncShotStage(db, env as never, 'nope', 'start');
  expect(db.sqlite.prepare('SELECT COUNT(*) AS n FROM stage_record').get()).toEqual({ n: 0 });
});
