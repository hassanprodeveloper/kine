// project.stages + project.next (V2-T05, ST-05): fresh project, half-done project, reopened scene; deterministic order.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectNextResultSchema, ProjectStagesResultSchema, querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query as stagesQuery } from './projectStages';
import { query as nextQuery } from './projectNext';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
const ctx = (projectId: string | null = 'p') => {
  const engine = { get: () => ({ current: (id: string) => (id === 'p' ? { root: '', db: { sqlite: db } } : undefined) }) } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof stagesQuery.handle>[0];
};
const stages = () => ProjectStagesResultSchema.parse(stagesQuery.handle(ctx(), {})).stages;
const next = () => ProjectNextResultSchema.parse(nextQuery.handle(ctx(), {})).next;
const flat = () => next().map((n) => `${n.command}:${n.scope.id}${n.blockedBy ? '!' + n.blockedBy.stage : ''}`);

const scene = (id: string, order: string, approved = false): void =>
  void db.prepare('INSERT INTO scene (id, order_key, folder_name, approved_at) VALUES (?,?,?,?)').run(id, order, `f-${id}`, approved ? 5 : null);
const stage = (type: string, id: string, st: string, status: string): void =>
  void db.prepare('INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at) VALUES (?,?,?,?,?,?,1)').run(`${type}${id}${st}`, 'p', type, id, st, status);
const script = (): void =>
  void db.prepare("INSERT INTO script_version (id, version, source, rel_path, sha256, created_at) VALUES ('sv', 1, 'pasted', 'x.md', 'h', 1)").run();

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.pragma('foreign_keys = OFF');
});
afterEach(() => db.close());

describe('project.stages / project.next', () => {
  it('are discovered on the project stream with contracts', () => {
    for (const t of ['project.stages', 'project.next'] as const) {
      expect(discoverQueries().get(t)?.stream).toBe('project');
      expect(querySchemas[t]).toBeDefined();
    }
  });
  it('refuse when no film is open', () => {
    expect(() => stagesQuery.handle(ctx(null), {})).toThrow(/No film is open/);
    expect(() => nextQuery.handle(ctx(null), {})).toThrow(/No film is open/);
  });

  it('fresh project: nothing started, only a blocked script step', () => {
    expect(stages().map((s) => [s.stage, s.status, s.total])).toEqual([['script', 'not_started', 0], ['scenes', 'not_started', 0], ['scene', 'not_started', 0], ['shot', 'not_started', 0]]);
    const n = next();
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ command: 'script.approve', scope: { type: 'project', id: 'p' }, meta: { riskClass: 'lock' } });
    expect(n[0]!.blockedBy?.reason).toMatch(/no script/i);
    script();
    expect(next()[0]!.blockedBy).toBeUndefined();
  });

  it('half-done project: counts, urgency and ordered next steps', () => {
    script();
    stage('project', 'p', 'script', 'confirmed');
    stage('project', 'p', 'scenes', 'confirmed');
    scene('s2', 'b');
    scene('s1', 'a', true);
    stage('scene', 's1', 'scene', 'confirmed');
    stage('scene', 's2', 'scene', 'draft');
    const st = stages();
    expect(st[2]).toMatchObject({ stage: 'scene', status: 'draft', total: 2, counts: { confirmed: 1, draft: 1 } });
    expect(st[0]!.status).toBe('confirmed');
    expect(flat()).toEqual(['scene.approve:s2', 'shots.generateDrafts:s1', 'shots.generateDrafts:s2!scene', 'scene.reopen:s1']);
    const drafts = next().find((n) => n.command === 'shots.generateDrafts')!;
    expect(drafts.meta).toMatchObject({ riskClass: 'spend', spend: 'quote' });
    expect(flat()).toEqual(flat());
  });

  it('reopened scene: approve is available again, downstream is needs_review', () => {
    script();
    stage('project', 'p', 'script', 'confirmed');
    scene('s1', 'a');
    stage('scene', 's1', 'scene', 'draft');
    stage('shot', 'h1', 'shot', 'needs_review');
    expect(stages()[3]).toMatchObject({ status: 'needs_review', total: 1 });
    expect(flat()).toEqual(['scene.approve:s1', 'shots.generateDrafts:s1!scene']);
  });

  it('a plan that is not confirmed blocks the scene\'s generate action; a scene without a plan or with a skipped one is not blocked', () => {
    for (const id of ['s1', 's2', 's3']) { scene(id, id, true); stage('scene', id, 'scene', 'confirmed'); }
    stage('scene', 's1', 'plan', 'awaiting_confirmation');
    stage('scene', 's3', 'plan', 'skipped');
    const g = next().filter((n) => n.command === 'shots.generateDrafts');
    expect(g.map((n) => n.blockedBy?.stage)).toEqual(['plan', undefined, undefined]);
    expect(g[0]!.blockedBy?.reason).toBe("Confirm this scene's plan first.");
  });

  it('scenes out of date blocks scene.approve', () => {
    stage('project', 'p', 'scenes', 'needs_review');
    scene('s1', 'a');
    expect(next().find((n) => n.command === 'scene.approve')!.blockedBy?.stage).toBe('scenes');
  });
});
