// take.approve (W24, C13): selects the take and approves the shot; no job, attempt or take is created.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-gen-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  seed(over?: { modelId?: string | null; settings?: object; prompt?: string | null; duration?: number }): { cardId: string; shotId: string };
}

async function boot(name = 'Gen'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 });
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = (await call('command', 'project.create', { name }, 'app') as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  return {
    projectId: created.id,
    open,
    call: (type, payload) => call('command', type, payload, stream),
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
    seed(over = {}) {
      const ids = { cardId: ulid(), shotId: ulid() };
      open.tx((tx) => {
        tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
        tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
        tx.sqlite
          .prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(ids.shotId, 's1', 'a', 'SH03', over.duration ?? 5, over.modelId === undefined ? 'seedance-2.5' : over.modelId, JSON.stringify(over.settings ?? {}), '{}', over.prompt === undefined ? 'A fox runs' : over.prompt);
        tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','shot_video',?)").run(ids.cardId, ids.shotId);
      });
      return ids;
    },
  };
}

const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const addTake = (r: Rig, cardId: string, status: string) => {
  const id = ulid();
  r.open.tx((tx) => {
    tx.sqlite
      .prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES (?,?,1,'standard','{}',?,1)")
      .run(id, cardId, status);
  });
  return id;
};
const counts = (r: Rig) => ['take', 'attempt', 'job'].map((t) => rows(r, `SELECT COUNT(*) AS n FROM ${t}`)[0]!['n']);

describe('take.approve', () => {
  it('is registered on the project stream with schemas', () => {
    expect(discoverCommands().get('take.approve')?.stream).toBe('project');
    expect(commandSchemas['take.approve']).toBeDefined();
  });

  it('selects the take and approves the shot without creating a take, attempt or job', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    const takeId = addTake(r, cardId, 'ready');
    const before = counts(r);
    expect(await r.ok('take.approve', { takeId })).toEqual({ takeId, cardId, outcome: 'approved' });
    expect(rows(r, 'SELECT selected_take_id FROM card WHERE id = ?', cardId)[0]).toEqual({ selected_take_id: takeId });
    expect(rows(r, 'SELECT approved_at FROM take WHERE id = ?', takeId)[0]).toEqual({ approved_at: 5000 });
    expect(rows(r, 'SELECT status, approved_at FROM shot WHERE id = ?', shotId)[0]).toEqual({ status: 'approved', approved_at: 5000 });
    expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'shot'", shotId)).toEqual([{ status: 'confirmed' }]);
    expect(counts(r)).toEqual(before);
  });

  it('answers already_approved on a repeat', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    const takeId = addTake(r, cardId, 'ready');
    await r.ok('take.approve', { takeId });
    expect(await r.ok('take.approve', { takeId })).toMatchObject({ outcome: 'already_approved' });
  });

  it('rejects an unknown take and a take that is not ready', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    const bad = await r.call('take.approve', { takeId: ulid() });
    expect(bad.ok).toBe(false);
    const takeId = addTake(r, cardId, 'generating');
    const res = await r.call('take.approve', { takeId });
    expect(res.ok).toBe(false);
    expect(rows(r, 'SELECT status FROM shot WHERE id = ?', shotId)[0]).not.toMatchObject({ status: 'approved' });
  });

  // V14-T01 (6.04): selecting or approving a different take on shot N marks the chained shot N+1 stale.
  const chainNext = (r: Rig, withTake: boolean) => {
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override,chain_prev) VALUES ('nx','s1','b','SH04',5,'seedance-2.5','{}','{}','p',1)").run();
      tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id,take_count) VALUES ('nxc','n1','shot_video','nx',?)").run(withTake ? 1 : 0);
    });
  };
  const stale = (r: Rig) => rows(r, "SELECT stale_chain_at FROM shot WHERE id = 'nx'")[0];

  it('approving a different take than the selected one marks the chained next shot stale', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    chainNext(r, true);
    const a = addTake(r, cardId, 'ready');
    const t2 = ulid();
    r.open.db.sqlite.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES (?,?,2,'standard','{}','ready',1)").run(t2, cardId);
    await r.ok('take.approve', { takeId: a });
    expect(stale(r)).toEqual({ stale_chain_at: null });
    await r.ok('take.approve', { takeId: t2 });
    expect(stale(r)).toEqual({ stale_chain_at: 5000 });
  });

  it('CT-09 replacing an approved take marks the chained run and the next shot needs_review; a first approval marks nothing', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    r.open.tx((tx) => {
      for (const [id, key, chain] of [['sh2', 'b', 1], ['sh3', 'c', 1], ['sh4', 'd', 0]] as const) {
        tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,chain_prev) VALUES (?,?,?,?,4,'{}',?)").run(id, 's1', key, id, chain);
        tx.sqlite.prepare("INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES (?,?,?,?,?,?,1)").run(`st-${id}`, r.projectId, 'shot', id, 'shot', 'confirmed');
      }
    });
    const stages = () => rows(r, "SELECT subject_id AS id, status FROM stage_record WHERE subject_id IN ('sh2','sh3','sh4') ORDER BY subject_id");
    const t1 = addTake(r, cardId, 'ready');
    await r.ok('take.approve', { takeId: t1 });
    expect(stages().map((s) => s['status'])).toEqual(['confirmed', 'confirmed', 'confirmed']);
    const t2 = ulid();
    r.open.tx((tx) => void tx.sqlite.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES (?,?,2,'standard','{}','ready',1)").run(t2, cardId));
    const before = counts(r);
    await r.ok('take.approve', { takeId: t2 });
    expect(stages().map((s) => s['status'])).toEqual(['needs_review', 'needs_review', 'confirmed']);
    expect(counts(r)).toEqual(before);
    expect(shotId).toBeDefined();
  });
});
