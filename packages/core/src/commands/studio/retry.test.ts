// studio.retry (V17-T05): fake adapter and tracker stubs, real project db.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openProjectDb, type ProjectDb } from '../../project/db';
import type { HandlerCtx } from '../define';
import { command } from './retry';

const migrations = resolve(__dirname, '../../../../../migrations/project');
let dir: string;
let db: ProjectDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-sretry-'));
  db = openProjectDb(dir, { migrationsFolder: migrations });
  db.sqlite.prepare("INSERT INTO project (id, name, slug, schema_version, settings_json, style_json, created_at, updated_at) VALUES ('p','Studio','_studio',1,'{}','{}',1,1)").run();
  db.sqlite.prepare("INSERT INTO node (id, type, canvas, ref_id, idem_key, state, approval, x, y, created_at, updated_at) VALUES ('n1','studio','studio',NULL,'studio','ready','none',0,0,1,1)").run();
  db.sqlite.prepare("INSERT INTO card (id, node_id, kind, take_count) VALUES ('c1','n1','studio',0)").run();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function seed(state: string, id = 't1') {
  db.sqlite.prepare("INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, created_at) VALUES (?,'c1',1,0,'standard','seedance-2.5','byteplus','{}',?,1)").run(id, state);
  db.sqlite.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?,?,1,'user',?,1)").run(`a-${id}`, id, state);
}

function rig(listed: Array<{ providerJobId: string }> = []) {
  const events: Array<{ type: string; data: Record<string, unknown> }> = [];
  const listForReconcile = vi.fn(async () => listed);
  const submit = vi.fn();
  const open = {
    id: 'p',
    db,
    events: { emit: (e: Array<{ type: string; data: Record<string, unknown> }>) => void events.push(...e) },
    tx: <T>(fn: (tx: { sqlite: ProjectDb['sqlite']; orm: unknown }) => T): T => db.sqlite.transaction(() => fn({ sqlite: db.sqlite, orm: db.orm }))() as T,
  };
  const tracker = { release: vi.fn(), track: vi.fn(() => true), hold: vi.fn(() => true) };
  const engine = {
    get: (k: string) => (k === 'projects' ? { current: () => open } : k === 'tracker' ? tracker : { for: () => ({ listForReconcile, submit, getStatus: async () => new Map() }) }),
  };
  const ctx = { client: { id: 'c', permissions: [] }, now: 1000, engine, projectId: 'p' } as unknown as HandlerCtx;
  return { ctx, events, submit, listForReconcile };
}
const attempts = () => db.sqlite.prepare('SELECT take_id, number, state FROM attempt ORDER BY take_id, number').all();

describe('studio.retry', () => {
  it('a failed take gets attempt n+1 waiting', async () => {
    seed('failed');
    const { ctx, events } = rig();
    expect(await command.handle(ctx, { takeId: 't1' })).toEqual({});
    expect(attempts()).toEqual([{ take_id: 't1', number: 1, state: 'failed' }, { take_id: 't1', number: 2, state: 'waiting' }]);
    expect(events.some((e) => e.type === 'attempt.updated' && e.data['state'] === 'waiting')).toBe(true);
  });

  it('an unknown take runs the status check, makes no new attempt and stays unknown when nothing matches', async () => {
    seed('unknown');
    db.sqlite.prepare("INSERT INTO job (id, attempt_id, provider, model_id, idem_key, mode, submit_started_at) VALUES ('j1','a-t1','byteplus','seedance-2.5','k','async',300)").run();
    const { ctx, submit, listForReconcile } = rig([]);
    await command.handle(ctx, { takeId: 't1' });
    expect(listForReconcile).toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(attempts()).toEqual([{ take_id: 't1', number: 1, state: 'unknown' }]);
  });

  it('refuses a ready take and an unknown id', async () => {
    seed('ready');
    const { ctx } = rig();
    await expect(command.handle(ctx, { takeId: 't1' })).rejects.toMatchObject({ kine: { code: 'invalid_request', message: 'nothing to retry' } });
    await expect(command.handle(ctx, { takeId: 'zzz' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(attempts()).toHaveLength(1);
  });
});
