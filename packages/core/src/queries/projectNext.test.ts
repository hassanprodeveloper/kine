// project.next provider-readiness block (V17-T10, A-O8): status column only, no vault, no provider call.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HandlerCtx } from '../commands/define';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { query } from './projectNext';

const dbs: SqliteDb[] = [];
afterEach(() => void dbs.splice(0).forEach((d) => d.close()));

type Cred = { provider: string; kind: string; status: string };
function run(opts: { approved?: boolean; creds: Cred[]; shotModel?: string | null; projectDefault?: string | null }) {
  const db = openSqlite(':memory:');
  dbs.push(db);
  db.exec(`CREATE TABLE script_version (id TEXT); INSERT INTO script_version VALUES ('v1');
    CREATE TABLE scene (id TEXT, order_key TEXT, approved_at INTEGER);
    CREATE TABLE shot (id TEXT, scene_id TEXT, order_key TEXT, model_id TEXT);
    CREATE TABLE project (settings_json TEXT);
    CREATE TABLE stage_record (subject_type TEXT, subject_id TEXT, stage TEXT, status TEXT);
    INSERT INTO stage_record VALUES ('project','p1','script','confirmed');`);
  db.prepare('INSERT INTO scene VALUES (?,?,?)').run('s1', 'a', opts.approved === false ? null : 1);
  if (opts.shotModel !== undefined) db.prepare('INSERT INTO shot VALUES (?,?,?,?)').run("h1", "s1", "a", opts.shotModel);
  db.prepare('INSERT INTO project VALUES (?)').run(JSON.stringify({ defaultVideoModel: opts.projectDefault ?? null }));
  const models = new Map([['kling-3.0', { id: 'kling-3.0', provider: 'kling', modality: 'video' }], ['seedance-2.0', { id: 'seedance-2.0', provider: 'byteplus', modality: 'video' }]]);
  const vault = vi.fn();
  const services: Record<string, unknown> = {
    projects: { current: () => ({ db: { sqlite: db } }) },
    catalog: { get: (id: string) => models.get(id) },
    credentials: { list: () => opts.creds, get: vault },
    settings: { get: () => ({ videoModel: null }) },
  };
  const ctx = { projectId: 'p1', now: 0, engine: { get: (k: string) => services[k], has: (k: string) => k in services } } as unknown as HandlerCtx;
  const res = query.handle(ctx, {}) as { next: { command: string; scope: { id: string }; blockedBy?: { stage: string; reason: string } }[] };
  return { item: res.next.find((n) => n.command === 'shots.generateDrafts' && n.scope.id === 's1'), vault };
}

describe('project.next provider block', () => {
  it('no key', () => {
    const r = run({ creds: [], projectDefault: 'kling-3.0' });
    expect(r.item?.blockedBy).toEqual({ stage: 'provider', reason: 'Add a Kling key in Providers first.' });
    expect(r.vault).not.toHaveBeenCalled();
  });
  it('invalid key', () => {
    const r = run({ creds: [{ provider: 'kling', kind: 'api_key', status: 'invalid' }], shotModel: 'kling-3.0' });
    expect(r.item?.blockedBy).toEqual({ stage: 'provider', reason: 'Kling is paused: the key was rejected. Resume it in Providers.' });
  });
  it('quota', () => {
    const r = run({ creds: [{ provider: 'byteplus', kind: 'api_key', status: 'quota' }], projectDefault: 'seedance-2.0' });
    expect(r.item?.blockedBy).toEqual({ stage: 'provider', reason: 'BytePlus is paused: its quota is used up. Resume it in Providers.' });
  });
  it('valid key: no block', () => {
    const r = run({ creds: [{ provider: 'kling', kind: 'api_key', status: 'valid' }], projectDefault: 'kling-3.0' });
    expect(r.item?.blockedBy).toBeUndefined();
  });
  it('unapproved scene keeps the scene block', () => {
    const r = run({ approved: false, creds: [], projectDefault: 'kling-3.0' });
    expect(r.item?.blockedBy?.stage).toBe('scene');
  });
});
