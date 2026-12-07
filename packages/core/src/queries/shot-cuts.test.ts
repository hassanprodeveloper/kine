// shot.cuts (V7-T02): stored cuts in order, the fallback cut for a shot without rows, unknown shot refused.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './shot-cuts';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SHOT = '01JABCDEFGHJKMNPQRSTVWXYZ0';
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','S001_a')");
  db.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,?,?)').run(SHOT, 's', 'a', 'SH01', 5, JSON.stringify({ subjectAction: 'she runs', shotSize: 'MS' }));
});
afterEach(() => db.close());

const ctx = (): Parameters<typeof query.handle>[0] => {
  const projects = { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as Parameters<typeof query.handle>[0];
};

describe('shot.cuts', () => {
  it('is discovered on the project stream with schemas', () => {
    expect(discoverQueries().get('shot.cuts')?.stream).toBe('project');
    expect(querySchemas['shot.cuts']).toBeDefined();
  });
  it('returns the one cut built from the spec for a shot without rows', () => {
    expect(query.handle(ctx(), { shotId: SHOT })).toEqual({ cuts: [{ ord: 1, startSec: 0, endSec: 5, framing: 'MS', angle: null, move: null, action: 'she runs', dialogue: null, refs: [] }] });
  });
  it('returns stored cuts ordered by ord', () => {
    const ins = db.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,refs_json) VALUES (?,?,?,?,?,?,'[]')");
    ins.run('b', SHOT, 2, 3, 5, 'second');
    ins.run('a', SHOT, 1, 0, 3, 'first');
    const r = query.handle(ctx(), { shotId: SHOT }) as { cuts: { action: string }[] };
    expect(r.cuts.map((c) => c.action)).toEqual(['first', 'second']);
  });
  it('refuses an unknown shot as invalid_request', () => {
    expect(() => query.handle(ctx(), { shotId: '01JABCDEFGHJKMNPQRSTVWXYZ9' })).toThrow(/unknown shot/);
  });
});
