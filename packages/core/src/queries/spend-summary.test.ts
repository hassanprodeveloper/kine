// spend.summary (DL-17): provider-reported sums per unit, no estimates, currencies kept apart.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SpendSummaryResult } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './spend-summary';

const DIR = resolve(__dirname, '../../../../migrations/project');
let db: InstanceType<typeof Database>;
let n = 0;
const take = (card: string, usage: object | null, deleted = false): void =>
  void db
    .prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,usage_json,deleted_at,created_at) VALUES (?,?,?,'standard','m','{}','ready',?,?,1)")
    .run(`t${++n}`, card, n, usage === null ? null : JSON.stringify(usage), deleted ? 5 : null);
beforeEach(() => {
  n = 0;
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  for (const s of ['s1', 's2']) {
    db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES (?,'shots',?,?,'ready','none',1,1)").run(`n-${s}`, `scene:${s}`, s);
    db.prepare("INSERT INTO card (id,node_id,kind) VALUES (?,?,'shot_video')").run(`c-${s}`, `n-${s}`);
  }
  take('c-s1', { tokens: 100, seconds: 5, cost_usd: 0.5 });
  take('c-s1', { tokens: 50, images: 2, cost_usd: 0.25, cost_eur: 1 });
  take('c-s1', null);
  take('c-s1', { tokens: 999 }, true);
  take('c-s2', { seconds: 10 });
});
afterEach(() => db.close());

const run = (scope: 'take' | 'scene' | 'project', id: string) => {
  const projects = { current: () => ({ root: '/x', db: { sqlite: db } }) };
  return query.handle({ client: { id: 'c', permissions: [] }, now: 1, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as Parameters<typeof query.handle>[0], { scope, id }) as SpendSummaryResult;
};

describe('spend.summary', () => {
  it('is discovered on the project stream', () => expect(discoverQueries().get('spend.summary')?.stream).toBe('project'));
  it('sums a scene per unit, keeps currencies apart, counts takes without usage, skips deleted takes', () => {
    const r = run('scene', 's1');
    expect(r.units).toEqual({ tokens: 150, seconds: 5, images: 2 });
    expect(r.costs).toEqual(expect.arrayContaining([{ currency: 'USD', amount: 0.75 }, { currency: 'EUR', amount: 1 }]));
    expect(r.costs).toHaveLength(2);
    expect(r).toMatchObject({ takesCounted: 2, takesWithoutUsage: 1 });
  });
  it('sums the project and one take', () => {
    expect(run('project', 'p').units).toEqual({ tokens: 150, seconds: 15, images: 2 });
    expect(run('take', 't1')).toMatchObject({ units: { tokens: 100, seconds: 5 }, takesCounted: 1 });
    expect(run('take', 't3')).toMatchObject({ units: {}, costs: [], takesCounted: 0, takesWithoutUsage: 1 });
  });
});
