// card.generate: take + attempt committed in one tx before any submit hook fires (Task 1.25, 04 §2).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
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
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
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

const setProject = (r: Rig, v: unknown): void => void r.open.db.sqlite.prepare('UPDATE project SET settings_json = ?').run(JSON.stringify(v));

describe('card.createKeyframe', () => {
  it('is registered with schemas', () => {
    expect(discoverCommands().get('card.createKeyframe')?.stream).toBe('project');
    expect(discoverCommands().get('shot.dismissStaleChain')?.stream).toBe('project');
    expect(commandSchemas['card.createKeyframe']).toBeDefined();
  });

  it('persists the start keyframe card before any work; a repeat answers created: false', async () => {
    const r = await boot();
    const { shotId } = r.seed();
    const a = await r.ok<{ cardId: string; created: boolean }>('card.createKeyframe', { shotId, which: 'start' });
    expect(a.created).toBe(true);
    expect(rows(r, "SELECT kind, shot_id, node_id, take_count FROM card WHERE id = ?", a.cardId)).toEqual([{ kind: 'keyframe_start', shot_id: shotId, node_id: 'n1', take_count: 0 }]);
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
    expect(await r.ok('card.createKeyframe', { shotId, which: 'start' })).toEqual({ cardId: a.cardId, created: false });
  });

  it('refuses end with invalid_request when the manifest has no last-frame support', async () => {
    const r = await boot();
    const { shotId } = r.seed();
    r.open.db.sqlite.prepare("UPDATE shot SET model_id = 'kling-3.0-turbo' WHERE id = ?").run(shotId);
    const res = await r.call('card.createKeyframe', { shotId, which: 'end' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('invalid_request');
    expect(rows(r, "SELECT * FROM card WHERE kind = 'keyframe_end'")).toEqual([]);
  });

  it('generates a keyframe take with the image model, node-first; a chained shot refuses dependency_blocked (DL-09)', async () => {
    const r = await boot();
    setProject(r, { defaultImageModel: 'seedream-5.5' });
    const { shotId } = r.seed();
    const { cardId } = await r.ok<{ cardId: string }>('card.createKeyframe', { shotId, which: 'start' });
    const { takeIds } = await r.ok<{ takeIds: string[] }>('card.generate', { cardId });
    const take = rows(r, 'SELECT * FROM take WHERE id = ?', takeIds[0])[0]!;
    expect(take).toMatchObject({ card_id: cardId, model_id: 'seedream-5.5', status: 'waiting' });
    expect(JSON.parse(take.request_json as string)).toMatchObject({ assetRole: 'keyframe', relPath: 'scenes/S012_rooftop/SH03/keyframes/start_v01.png' });
    // chained: the previous shot is not approved
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('prev','s1','0','SH02',5,'seedance-2.5','{}','{}','p')").run();
      tx.sqlite.prepare('UPDATE shot SET chain_prev = 1 WHERE id = ?').run(shotId);
    });
    const refused = await r.call('card.generate', { cardId, force: true });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.code).toBe('dependency_blocked');
    expect(rows(r, 'SELECT * FROM take')).toHaveLength(1);
  });

  it('an approved start keyframe goes in the video request as first_frame; approving it leaves the shot unapproved', async () => {
    const r = await boot();
    setProject(r, { defaultImageModel: 'seedream-5.5' });
    const { shotId, cardId: videoCard } = r.seed();
    const { cardId } = await r.ok<{ cardId: string }>('card.createKeyframe', { shotId, which: 'start' });
    const { takeIds } = await r.ok<{ takeIds: string[] }>('card.generate', { cardId });
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','keyframe','scenes/k.png','ready','generated',1)").run();
      tx.sqlite.prepare("UPDATE take SET status = 'ready', output_asset_id = 'a1' WHERE id = ?").run(takeIds[0]);
    });
    await r.ok('take.approve', { takeId: takeIds[0] });
    expect(rows(r, 'SELECT approved_at FROM shot WHERE id = ?', shotId)[0]).toEqual({ approved_at: null });
    const v = await r.ok<{ takeIds: string[] }>('card.generate', { cardId: videoCard });
    const req = JSON.parse(rows(r, 'SELECT request_json FROM take WHERE id = ?', v.takeIds[0])[0]!.request_json as string);
    expect(req.references).toEqual([{ assetId: 'a1', role: 'first_frame' }]);
  });

  it('shot.dismissStaleChain clears the marker; regenerate clears it too', async () => {
    const r = await boot();
    const { shotId, cardId } = r.seed();
    r.open.db.sqlite.prepare('UPDATE shot SET stale_chain_at = 9 WHERE id = ?').run(shotId);
    await r.ok('shot.dismissStaleChain', { shotId });
    expect(rows(r, 'SELECT stale_chain_at FROM shot')[0]).toEqual({ stale_chain_at: null });
    r.open.db.sqlite.prepare('UPDATE shot SET stale_chain_at = 9 WHERE id = ?').run(shotId);
    await r.ok('card.generate', { cardId });
    expect(rows(r, 'SELECT stale_chain_at FROM shot')[0]).toEqual({ stale_chain_at: null });
  });
});
