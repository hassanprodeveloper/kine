// lessons.list (DL-100): lessons with scope and counters, newest first, optional status filter.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './lessons';

const DIR = resolve(__dirname, '../../../../migrations/project');
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
});
afterEach(() => db.close());

const ctx = (): Parameters<typeof query.handle>[0] => {
  const projects = { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as Parameters<typeof query.handle>[0];
};

describe('lessons.list', () => {
  it('is discovered on the project stream', () => {
    expect(discoverQueries().get('lessons.list')?.stream).toBe('project');
  });

  it('returns the scoped fields, newest first, and filters by status', () => {
    db.prepare("INSERT INTO lesson (id,text,status) VALUES ('old','Keep it red.','approved')").run();
    db.prepare("INSERT INTO lesson (id,text,status,category,scope_kind,scope_id,evidence_count,created_at,updated_at) VALUES ('new','Hold the coat.','proposed','outfit_or_prop_drift','subject','s1',2,5,6)").run();
    const all = query.handle(ctx(), {}) as { lessons: Record<string, unknown>[] };
    expect(all.lessons.map((l) => l.id)).toEqual(['new', 'old']);
    expect(all.lessons[0]).toMatchObject({ category: 'outfit_or_prop_drift', scopeKind: 'subject', scopeId: 's1', evidenceCount: 2, appliedCount: 0, regressCount: 0, lastAppliedAt: null });
    expect(all.lessons[1]).toMatchObject({ scopeKind: 'film', scopeId: null, evidenceCount: 0 });
    expect((query.handle(ctx(), { status: 'approved' }) as { lessons: unknown[] }).lessons).toHaveLength(1);
  });

  it('lists the distinct takes that taught a lesson, oldest first', () => {
    db.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','c','k','ready','none',1,1);
      INSERT INTO card (id,node_id,kind) VALUES ('c1','n','shot_video');
      INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('tB','c1',2,'standard','{}','ready',9),('tA','c1',1,'standard','{}','ready',3);
      INSERT INTO lesson (id,text,status) VALUES ('L','x','proposed');`);
    for (const [id, t] of [['i1', 'tB'], ['i2', 'tA'], ['i3', 'tA']]) db.prepare("INSERT INTO issue (id,take_id,card_kind,subject_ids_json,source,created_at,lesson_id) VALUES (?,?,'shot_video','[]','review',1,'L')").run(id, t);
    const out = query.handle(ctx(), {}) as { lessons: { evidenceTakeIds: string[] }[] };
    expect(out.lessons[0]!.evidenceTakeIds).toEqual(['tA', 'tB']);
  });

  it('reports the per-film opt-in to app lessons (default off)', () => {
    expect((query.handle(ctx(), {}) as { useAppLessons: boolean }).useAppLessons).toBe(false);
    db.prepare('UPDATE project SET settings_json = ?').run('{"lessons":{"useAppLessons":true}}');
    expect((query.handle(ctx(), {}) as { useAppLessons: boolean }).useAppLessons).toBe(true);
  });
});
