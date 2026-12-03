// take.select (DL-99): accept or restore a take.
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
const addTake = (r: Rig, cardId: string, status: string, number = 1) => {
  const id = ulid();
  r.open.tx((tx) => {
    tx.sqlite
      .prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES (?,?,?,'standard','{}',?,1)")
      .run(id, cardId, number, status);
  });
  return id;
};

const insertLook = (r: Rig, cardId: string, lockedAt: number | null) => {
  r.open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO subject (id,kind,name,slug,fields_json,node_id) VALUES ('sb1','character','A','a','{}','n1')").run();
    tx.sqlite.prepare('INSERT INTO look (id,subject_id,name,slug,locked_at) VALUES (?,?,?,?,?)').run('lk1', 'sb1', 'L', 'l', lockedAt);
    tx.sqlite.prepare('UPDATE card SET look_id = ? WHERE id = ?').run('lk1', cardId);
  });
};

describe('take.select', () => {
  it('is registered with schemas', () => {
    expect(discoverCommands().get('take.select')?.stream).toBe('project');
    expect(commandSchemas['take.select']).toBeDefined();
  });

  it('selects a newer take, then restores an older one, deleting nothing', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    const a = addTake(r, cardId, 'ready');
    const b = addTake(r, cardId, 'ready', 2);
    expect(await r.ok('take.select', { takeId: b })).toEqual({ cardId, takeId: b });
    expect(rows(r, 'SELECT current_take_id, selected_take_id FROM card WHERE id = ?', cardId)[0]).toEqual({ current_take_id: b, selected_take_id: b });
    await r.ok('take.select', { takeId: a });
    expect(rows(r, 'SELECT current_take_id, selected_take_id FROM card WHERE id = ?', cardId)[0]).toEqual({ current_take_id: a, selected_take_id: a });
    expect(rows(r, 'SELECT COUNT(*) AS n FROM take WHERE deleted_at IS NULL')[0]).toEqual({ n: 2 });
  });

  it('refuses a non-ready or unknown take', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    expect((await r.call('take.select', { takeId: addTake(r, cardId, 'generating') })).ok).toBe(false);
    expect((await r.call('take.select', { takeId: ulid() })).ok).toBe(false);
  });

  it('keeps an approved shot only for the approved take, else refuses locked', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    const a = addTake(r, cardId, 'ready');
    const b = addTake(r, cardId, 'ready', 2);
    await r.ok('take.approve', { takeId: a });
    const res = await r.call('take.select', { takeId: b });
    expect(res).toMatchObject({ ok: false, error: { code: 'locked', message: 'Unapprove the shot first' } });
    await r.ok('take.select', { takeId: a });
    expect(rows(r, 'SELECT status FROM shot WHERE id = ?', shotId)[0]).toEqual({ status: 'approved' });
  });

  it('refuses a take of a locked look with the look.lock hint', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    const a = addTake(r, cardId, 'ready');
    insertLook(r, cardId, 9);
    const res = await r.call('take.select', { takeId: a });
    expect(res).toMatchObject({ ok: false, error: { code: 'locked' } });
    expect((res as { error: { message: string } }).error.message).toContain('look.lock');
  });

  // V14-T01 (6.04): selecting or approving a different take on shot N marks the chained shot N+1 stale.
  const chainNext = (r: Rig, withTake: boolean) => {
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override,chain_prev) VALUES ('nx','s1','b','SH04',5,'seedance-2.5','{}','{}','p',1)").run();
      tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id,take_count) VALUES ('nxc','n1','shot_video','nx',?)").run(withTake ? 1 : 0);
    });
  };
  const stale = (r: Rig) => rows(r, "SELECT stale_chain_at FROM shot WHERE id = 'nx'")[0];

  it('sets stale_chain_at on the chained next shot that has a take when another take is selected', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    chainNext(r, true);
    const a = addTake(r, cardId, 'ready');
    const b = addTake(r, cardId, 'ready', 2);
    await r.ok('take.select', { takeId: a });
    expect(stale(r)).toEqual({ stale_chain_at: null }); // first selection: nothing changed
    await r.ok('take.select', { takeId: b });
    expect(stale(r)).toEqual({ stale_chain_at: 5000 });
  });

  it('does not mark a chained shot that has no take yet', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    chainNext(r, false);
    await r.ok('take.select', { takeId: addTake(r, cardId, 'ready') });
    await r.ok('take.select', { takeId: addTake(r, cardId, 'ready', 2) });
    expect(stale(r)).toEqual({ stale_chain_at: null });
  });
});
