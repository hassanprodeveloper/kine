// scene.fixRoundQuote (V9-T06, RV-06): read-only; rejects an unknown scene.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './scene-fix-round-quote';

const DIR = resolve(__dirname, '../../../../migrations/project');
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  db.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S1')").run();
  db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json) VALUES ('sh1','s1','a','Sh1',5,'m1','{}','{}')").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','k','ready','none',1,1)").run();
  db.prepare("INSERT INTO card (id,node_id,kind,shot_id,current_take_id) VALUES ('c1','n1','shot_video','sh1','T1')").run();
  const rec = JSON.stringify({ review: { scores: { identity: 3, action: 3, camera: 3, look: 3, technical: 2 }, pass: false, summary: 's', issueIds: ['i1'], runId: 'r', reviewedAt: 1 }, qc: null, fixRound: null });
  db.prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,usage_json,created_at,review_json) VALUES ('T1','c1',1,'standard','m1','{\"prompt\":\"a\"}','ready','{\"credits\":4}',1,?)").run(rec);
  db.prepare("INSERT INTO issue (id,take_id,card_kind,subject_ids_json,category,severity,source,created_at) VALUES ('i1','T1','shot_video','[]','camera_motion','high','review',1)").run();
});
afterEach(() => db.close());

const ctx = (): Parameters<typeof query.handle>[0] => {
  const projects = { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as Parameters<typeof query.handle>[0];
};

describe('scene.fixRoundQuote', () => {
  it('is discovered on the project stream', () => {
    expect(discoverQueries().get('scene.fixRoundQuote')?.stream).toBe('project');
  });
  it('returns the batch and its quote and writes nothing', () => {
    const before = (db.prepare('SELECT COUNT(*) AS n FROM take').get() as { n: number }).n;
    const r = query.handle(ctx(), { sceneId: 's1' }) as { items: unknown[]; needsYou: unknown[]; quote: { amount: number }; openRound: null };
    expect(r.items).toEqual([{ takeId: 'T1', shotId: 'sh1', issueIds: ['i1'] }]);
    expect(r.quote.amount).toBe(4);
    expect(r.openRound).toBeNull();
    expect((db.prepare('SELECT COUNT(*) AS n FROM take').get() as { n: number }).n).toBe(before);
  });
  it('rejects an unknown scene', () => {
    expect(() => query.handle(ctx(), { sceneId: 'nope' })).toThrow();
  });
});
