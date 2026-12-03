import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openProjectDb } from '../project/db';
import { REAL_PROJECT_MIGRATIONS } from '../project/__fixtures__/v2-db';
import { vi } from 'vitest';
import { deleteStage, listStagesBySubject, listStages, moveStage, recomputeScenesStage, upsertStage } from './repo';

let dir: string;
let p: ReturnType<typeof openProjectDb>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-stage-'));
  p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  p.sqlite.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p1','P','p',11,1,1)").run();
});
afterEach(() => {
  p.close();
  rmSync(dir, { recursive: true, force: true });
});

it('upsert inserts, then updates the same (subject, stage) row in place', () => {
  const a = upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'looks', status: 'draft', now: 10 });
  expect(a).toMatchObject({ status: 'draft', reason: null, updatedAt: 10, reopenCount: 0 });
  const b = upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'looks', status: 'needs_review', reason: 'invalidated', now: 20 });
  expect(b).toMatchObject({ id: a.id, status: 'needs_review', reason: 'invalidated', updatedAt: 20 });
  expect(listStages(p.orm, 'p1')).toHaveLength(1);
});

it('lists by subject and rejects a bad status', () => {
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'looks', status: 'confirmed', now: 1 });
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'shots', status: 'draft', now: 2 });
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's2', stage: 'looks', status: 'draft', now: 3 });
  expect(listStagesBySubject(p.orm, 'p1', 'scene', 's1').map((r) => r.stage)).toEqual(['looks', 'shots']);
  expect(() => upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'x', status: 'bogus' as never, now: 1 })).toThrow();
});

const emit = vi.fn();
const env = (now = 10) => ({ projectId: 'p1', now, emit });
const mv = (status: 'draft' | 'confirmed' | 'needs_review', extra: object = {}) =>
  moveStage(p.orm, env(), { subjectType: 'scene', subjectId: 's1', stage: 'scene', status, eventReason: 'user', ...extra });

it('moveStage inserts with previousStatus null, then emits only on a change', () => {
  emit.mockReset();
  const a = mv('draft');
  expect(emit).toHaveBeenCalledWith([{ type: 'stage.updated', entityId: a.id, data: { projectId: 'p1', stage: 'scene', subjectId: 's1', status: 'draft', previousStatus: null, reason: 'user' } }]);
  mv('draft');
  expect(emit).toHaveBeenCalledTimes(1);
  mv('confirmed');
  expect(emit.mock.calls[1]![0][0].data).toMatchObject({ status: 'confirmed', previousStatus: 'draft' });
  expect(listStages(p.orm, 'p1')).toHaveLength(1);
});

it('moveStage stores the column reason only with needs_review and counts a reopen', () => {
  expect(mv('draft', { reason: 'invalidated' }).reason).toBeNull();
  expect(mv('needs_review', { reason: 'reopened' }).reason).toBe('reopened');
  const r = mv('draft', { reopen: true, eventReason: 'reopened' });
  expect(r).toMatchObject({ reason: null, reopenCount: 1 });
  expect(r.reopenedAt).not.toBeNull();
});

it('recomputeScenesStage: none → no row, all approved → confirmed, else draft, needs_review stays', () => {
  const s = p.sqlite;
  const scenes = () => listStagesBySubject(p.orm, 'p1', 'project', 'p1').find((x) => x.stage === 'scenes')?.status;
  recomputeScenesStage(p.orm, env(), 'user');
  expect(scenes()).toBeUndefined();
  s.prepare("INSERT INTO scene (id,order_key,folder_name,approved_at) VALUES ('a','a','a',1),('b','b','b',NULL)").run();
  recomputeScenesStage(p.orm, env(), 'user');
  expect(scenes()).toBe('draft');
  moveStage(p.orm, env(), { subjectType: 'project', subjectId: 'p1', stage: 'scenes', status: 'needs_review', reason: 'invalidated', eventReason: 'invalidated' });
  recomputeScenesStage(p.orm, env(), 'user');
  expect(scenes()).toBe('needs_review');
  recomputeScenesStage(p.orm, env(), 'engine', true);
  expect(scenes()).toBe('draft');
  s.prepare('UPDATE scene SET approved_at = 2').run();
  recomputeScenesStage(p.orm, env(), 'user');
  expect(scenes()).toBe('confirmed');
  s.prepare('DELETE FROM scene').run();
  recomputeScenesStage(p.orm, env(), 'user');
  expect(scenes()).toBeUndefined();
  deleteStage(p.orm, 'p1', 'scene', 's1', 'scene');
});
