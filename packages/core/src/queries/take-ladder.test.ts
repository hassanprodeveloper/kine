// take.ladder (V9-T05, RV-05): reads the take chain and writes nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './take-ladder';

const DIR = resolve(__dirname, '../../../../migrations/project');
const T1 = '01JABCDEFGHJKMNPQRSTVWXYZ1';
const T2 = '01JABCDEFGHJKMNPQRSTVWXYZ2';
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  db.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S1')").run();
  db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json) VALUES ('sh1','s1','a','Sh1',5,'m1','{}','{}')").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','k','ready','none',1,1)").run();
  db.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','sh1')").run();
  const rec = JSON.stringify({ review: { scores: { identity: 3, action: 3, camera: 3, look: 3, technical: 2 }, pass: false, summary: 's', issueIds: ['i1'], runId: 'r', reviewedAt: 1 }, qc: null, fixRound: null });
  db.prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,created_at,review_json) VALUES (?,'c1',1,'standard','m1','{\"prompt\":\"a\"}','ready',1,?)").run(T1, rec);
  db.prepare("INSERT INTO issue (id,take_id,card_kind,subject_ids_json,category,severity,source,created_at) VALUES ('i1',?,'shot_video','[]','text_or_watermark','high','review',1)").run(T1);
});
afterEach(() => db.close());

const ctx = (): Parameters<typeof query.handle>[0] => {
  const projects = { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as Parameters<typeof query.handle>[0];
};
const counts = (): number[] => ['take', 'issue', 'card', 'shot', 'stage_record', 'node'].map((t) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);

describe('take.ladder', () => {
  it('is discovered on the project stream', () => {
    expect(discoverQueries().get('take.ladder')?.stream).toBe('project');
  });

  it('first take: prompt_edit with take.revise; writes nothing', () => {
    const before = counts();
    const r = query.handle(ctx(), { takeId: T1 }) as { recommended: string; findings: { issueId: string }[]; rungs: { rung: string }[] };
    expect(r.recommended).toBe('prompt_edit');
    expect(r.findings[0]?.issueId).toBe('i1');
    expect(r.rungs.map((x) => x.rung)).toEqual(['prompt_edit', 'model_change']);
    expect(counts()).toEqual(before);
  });

  it('a revised child take marks prompt_edit tried and moves to model_change', () => {
    db.prepare("INSERT INTO take (id,card_id,number,kind,model_id,parent_take_id,request_json,status,created_at,review_json) SELECT ?,'c1',2,'standard','m1',?,'{\"prompt\":\"b\",\"revise\":{}}','ready',2,review_json FROM take WHERE id = ?").run(T2, T1, T1);
    const r = query.handle(ctx(), { takeId: T2 }) as { recommended: string; rungs: { rung: string; tried: boolean }[] };
    expect(r.rungs[0]).toMatchObject({ rung: 'prompt_edit', tried: true });
    expect(r.recommended).toBe('model_change');
  });

  it('refuses an unknown take', () => {
    expect(() => query.handle(ctx(), { takeId: '01JABCDEFGHJKMNPQRSTVWXYZ9' })).toThrow(/unknown take/);
  });
});
