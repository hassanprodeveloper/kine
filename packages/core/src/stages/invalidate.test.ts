import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openProjectDb } from '../project/db';
import { REAL_PROJECT_MIGRATIONS } from '../project/__fixtures__/v2-db';
import { invalidateForChain, invalidateForAsset, invalidateForBible, invalidateForVideoType, invalidateForLook, invalidateForScene, invalidateForScript, invalidateForStyle, invalidateForSubject } from './invalidate';
import { listStages, upsertStage } from './repo';

let dir: string;
let p: ReturnType<typeof openProjectDb>;
const emit = vi.fn();
const env = () => ({ projectId: 'p1', now: 99, emit });
const status = (type: 'scene' | 'shot' | 'project', id: string, stage: string) =>
  listStages(p.orm, 'p1').find((r) => r.subjectType === type && r.subjectId === id && r.stage === stage)?.status;

beforeEach(() => {
  emit.mockReset();
  dir = mkdtempSync(join(tmpdir(), 'kine-inv-'));
  p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  const s = p.sqlite;
  s.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p1','P','p',11,1,1)").run();
  for (const id of ['s1', 's2']) s.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES (?,?,?)").run(id, id, id);
  s.prepare("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('c1','character','C','c','n1')").run();
  s.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','sheet','x.png','ready','generated',1)").run();
  s.prepare("INSERT INTO look (id,subject_id,name,slug,locked_sheet_asset_id) VALUES ('l1','c1','L','l','a1')").run();
  const shot = (id: string, scene: string) =>
    s.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,'{}')").run(id, scene, id, id);
  shot('h1', 's1');
  shot('h2', 's1');
  shot('h3', 's2');
  s.prepare("INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('h1','c1','l1')").run();
  for (const [t, id, st] of [['project', 'p1', 'script'], ['project', 'p1', 'scenes'], ['scene', 's1', 'scene'], ['scene', 's2', 'scene'], ['shot', 'h1', 'shot'], ['shot', 'h2', 'shot'], ['shot', 'h3', 'shot']] as const)
    upsertStage(p.orm, { projectId: 'p1', subjectType: t, subjectId: id, stage: st, status: 'confirmed', now: 1 });
});
afterEach(() => {
  p.close();
  rmSync(dir, { recursive: true, force: true });
});

it('editing an asset marks the shots that reference it', () => {
  expect(invalidateForAsset(p.orm, env(), 'a1')).toBe(1);
  expect(status('shot', 'h1', 'shot')).toBe('needs_review');
  expect(status('shot', 'h2', 'shot')).toBe('confirmed');
  expect(emit).toHaveBeenCalledWith([expect.objectContaining({ type: 'stage.updated', data: { projectId: 'p1', stage: 'shot', subjectId: 'h1', status: 'needs_review', previousStatus: 'confirmed', reason: 'invalidated' } })]);
  expect(invalidateForLook(p.orm, env(), 'l1')).toBe(0);
});

it('editing one scene marks only that scene\'s stages', () => {
  expect(invalidateForScene(p.orm, env(), 's1', 'reopened')).toBe(2);
  expect(listStages(p.orm, 'p1').find((r) => r.subjectId === 'h1')?.reason).toBe('reopened');
  expect(emit.mock.calls[0]![0][0].data.reason).toBe('reopened');
  expect(status('shot', 'h1', 'shot')).toBe('needs_review');
  expect(status('shot', 'h2', 'shot')).toBe('needs_review');
  expect(status('shot', 'h3', 'shot')).toBe('confirmed');
  expect(status('scene', 's1', 'scene')).toBe('confirmed');
  expect(status('scene', 's2', 'scene')).toBe('confirmed');
});

it('a script change reaches scenes, scene stages and shots; keeps rows', () => {
  expect(invalidateForScript(p.orm, env())).toBe(6);
  expect(status('project', 'p1', 'script')).toBe('confirmed');
  expect(status('project', 'p1', 'scenes')).toBe('needs_review');
  expect(listStages(p.orm, 'p1')).toHaveLength(7);
});

it('is idempotent and only emits and spends nothing', () => {
  invalidateForScene(p.orm, env(), 's1');
  emit.mockClear();
  expect(invalidateForScene(p.orm, env(), 's1')).toBe(0);
  expect(emit).not.toHaveBeenCalled();
  invalidateForScript(p.orm, env());
  for (const call of emit.mock.calls) for (const e of call[0]) expect(e.type).toBe('stage.updated');
});

it('a video-type switch marks plans with results needs_review (the shipped list is the scene plan)', () => {
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'plan', status: 'confirmed', now: 1 });
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's2', stage: 'plan', status: 'failed', now: 1 });
  expect(invalidateForVideoType(p.orm, env())).toBe(1);
  expect(status('scene', 's1', 'plan')).toBe('needs_review');
  expect(status('scene', 's2', 'plan')).toBe('failed');
  expect(status('shot', 'h1', 'shot')).toBe('confirmed');
  expect(invalidateForVideoType(p.orm, env(), [{ subjectType: 'project', stage: 'scenes' }])).toBe(1);
  expect(status('project', 'p1', 'scenes')).toBe('needs_review');
});

it('a style relock marks every shot stage with results and nothing else', () => {
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'shot', subjectId: 'h3', stage: 'shot', status: 'failed', now: 2 });
  expect(invalidateForStyle(p.orm, env())).toBe(2);
  expect(status('shot', 'h1', 'shot')).toBe('needs_review');
  expect(status('shot', 'h3', 'shot')).toBe('failed');
  expect(status('scene', 's1', 'scene')).toBe('confirmed');
  expect(listStages(p.orm, 'p1').find((r) => r.subjectId === 'h1')?.reason).toBe('invalidated');
  expect(invalidateForStyle(p.orm, env())).toBe(0);
});

it('a bible change marks an existing plan with results and, through it, its shots; no plan row means nothing', () => {
  expect(invalidateForBible(p.orm, env(), 's1')).toBe(0);
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'bible', status: 'draft', now: 1 });
  upsertStage(p.orm, { projectId: 'p1', subjectType: 'scene', subjectId: 's1', stage: 'plan', status: 'confirmed', now: 1 });
  expect(invalidateForBible(p.orm, env(), 's1')).toBe(3);
  expect(status('scene', 's1', 'plan')).toBe('needs_review');
  expect(status('scene', 's1', 'bible')).toBe('draft');
  expect(status('shot', 'h1', 'shot')).toBe('needs_review');
  expect(status('shot', 'h3', 'shot')).toBe('confirmed');
  expect(invalidateForBible(p.orm, env(), 's1')).toBe(0);
});

it('editing a subject marks the shots that use any of its looks, nothing else', () => {
  expect(invalidateForSubject(p.orm, env(), 'c1')).toBe(1);
  expect(status('shot', 'h1', 'shot')).toBe('needs_review');
  expect(status('shot', 'h2', 'shot')).toBe('confirmed');
  expect(invalidateForSubject(p.orm, env(), 'nobody')).toBe(0);
});

const chainRig = (): void => {
  p.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s3','s3','s3')").run();
  for (const [id, chain] of [['k1', 0], ['k2', 1], ['k3', 1], ['k4', 0]] as const)
    p.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,chain_prev) VALUES (?,?,?,?,4,'{}',?)").run(id, 's3', id, id, chain);
  for (const id of ['k1', 'k2', 'k3', 'k4']) upsertStage(p.orm, { projectId: 'p1', subjectType: 'shot', subjectId: id, stage: 'shot', status: 'confirmed', now: 1 });
};

it('CT-09 chain change marks the chained run after the shot, not the unchained shot', () => {
  chainRig();
  expect(invalidateForChain(p.orm, env(), 'k1', { chain: true, continuity: true })).toBe(2);
  expect(['k1', 'k2', 'k3', 'k4'].map((id) => status('shot', id, 'shot'))).toEqual(['confirmed', 'needs_review', 'needs_review', 'confirmed']);
  expect(emit).toHaveBeenCalledTimes(2);
});

it('CT-09 continuity alone marks only the next shot, even when unchained; chain off + continuity off marks nothing', () => {
  chainRig();
  expect(invalidateForChain(p.orm, env(), 'k3', { chain: false, continuity: true })).toBe(1);
  expect(status('shot', 'k4', 'shot')).toBe('needs_review');
  expect(invalidateForChain(p.orm, env(), 'k1', { chain: false, continuity: false })).toBe(0);
});

it('CT-09 a shot without stage results is left alone (no row created)', () => {
  chainRig();
  p.sqlite.prepare("DELETE FROM stage_record WHERE subject_id = 'k2'").run();
  expect(invalidateForChain(p.orm, env(), 'k1', { chain: true, continuity: true })).toBe(1);
  expect(status('shot', 'k2', 'shot')).toBeUndefined();
});
