// take.reviseEstimate (S20-T05, DL-99 (3), DL-17): the source take's provider-reported usage, nothing invented.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './take-revise-estimate';

const DIR = resolve(__dirname, '../../../../migrations/project');
const TAKE = '01JABCDEFGHJKMNPQRSTVWXYZ0';
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','k','ready','none',1,1)").run();
  db.prepare("INSERT INTO card (id,node_id,kind) VALUES ('c1','n1','shot_video')").run();
});
afterEach(() => db.close());

const ctx = (): Parameters<typeof query.handle>[0] => {
  const projects = { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as Parameters<typeof query.handle>[0];
};
const take = (usage: string | null): void =>
  void db.prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,usage_json,created_at) VALUES (?,'c1',1,'standard','seedance-2.5','{}','ready',?,1)").run(TAKE, usage);

describe('take.reviseEstimate', () => {
  it('is discovered on the project stream', () => {
    expect(discoverQueries().get('take.reviseEstimate')?.stream).toBe('project');
  });
  it('equals the source take reported usage and names its model', () => {
    take('{"total_tokens":108900}');
    expect(query.handle(ctx(), { fromTakeId: TAKE })).toEqual({ credits: 108900, modelId: 'seedance-2.5' });
  });
  it('is 0 when the provider reported nothing (never estimated)', () => {
    take(null);
    expect(query.handle(ctx(), { fromTakeId: TAKE })).toEqual({ credits: 0, modelId: 'seedance-2.5' });
  });
  it('rejects an unknown take', () => {
    expect(() => query.handle(ctx(), { fromTakeId: TAKE })).toThrow();
  });
});
