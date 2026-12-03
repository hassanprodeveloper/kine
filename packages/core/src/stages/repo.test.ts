import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openProjectDb } from '../project/db';
import { REAL_PROJECT_MIGRATIONS } from '../project/__fixtures__/v2-db';
import { listStagesBySubject, listStages, upsertStage } from './repo';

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
