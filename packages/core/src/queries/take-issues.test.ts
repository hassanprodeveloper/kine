// take.issues (DL-99): the issues on one take, newest first; an unknown take is refused.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './take-issues';

const DIR = resolve(__dirname, '../../../../migrations/project');
const TAKE = '01JABCDEFGHJKMNPQRSTVWXYZ0';
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','k','ready','none',1,1)").run();
  db.prepare("INSERT INTO card (id,node_id,kind) VALUES ('c1','n1','shot_video')").run();
  db.prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,created_at) VALUES (?,'c1',1,'standard','seedance-2.5','{}','ready',1)").run(TAKE);
});
afterEach(() => db.close());

const ctx = (): Parameters<typeof query.handle>[0] => {
  const projects = { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as Parameters<typeof query.handle>[0];
};
const add = (id: string, createdAt: number, pin: object | null = null): void =>
  void db
    .prepare("INSERT INTO issue (id,take_id,card_kind,model_id,subject_ids_json,source,note,pin_json,created_at) VALUES (?,?,'shot_video','seedance-2.5','[\"s1\"]','user','note',?,?)")
    .run(id, TAKE, pin === null ? null : JSON.stringify(pin), createdAt);

describe('take.issues', () => {
  it('is discovered on the project stream', () => {
    expect(discoverQueries().get('take.issues')?.stream).toBe('project');
  });

  it('lists issues newest first with the pin and subjects decoded', () => {
    add('i1', 10);
    add('i2', 30, { frameMs: 500, x: 0.5 });
    add('i3', 20);
    const r = query.handle(ctx(), { takeId: TAKE }) as { issues: { id: string; pin: unknown; subjectIds: string[]; category: unknown }[] };
    expect(r.issues.map((i) => i.id)).toEqual(['i2', 'i3', 'i1']);
    expect(r.issues[0]).toMatchObject({ pin: { frameMs: 500, x: 0.5 }, subjectIds: ['s1'], category: null });
  });

  it('refuses an unknown take', () => {
    expect(() => query.handle(ctx(), { takeId: '01JABCDEFGHJKMNPQRSTVWXYZ9' })).toThrow();
  });
});
