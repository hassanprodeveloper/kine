// take.setEndState (V8-T03, DL-V8-T08): sets or clears a shot video take's end state.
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
const addTake = (r: Rig, cardId: string, modelId: string | null) => {
  const id = ulid();
  r.open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,created_at) VALUES (?,?,1,'standard',?,'{}','ready',1)").run(id, cardId, modelId);
  });
  return id;
};
const exec = (r: Rig, sql: string, ...args: unknown[]) => r.open.tx((tx) => void tx.sqlite.prepare(sql).run(...args));

const ES = { pose: 'standing', position: 'by the door', light: 'warm lamp', props: ['cup'] };
const withVideo = (r: Rig, takeId: string) => {
  exec(r, "INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('a1','video','take','scenes/x.mp4','ready','generated','video/mp4',1)");
  exec(r, 'UPDATE take SET output_asset_id = ? WHERE id = ?', 'a1', takeId);
};

describe('take.setEndState', () => {
  it('is registered on the project stream with schemas and safe meta', async () => {
    expect(discoverCommands().get('take.setEndState')?.stream).toBe('project');
    expect(commandSchemas['take.setEndState']).toBeDefined();
    const mod = await import('./set-end-state');
    expect(mod.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('stores the value with source user, then null clears it', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    const takeId = addTake(r, cardId, 'seedance-2.5');
    withVideo(r, takeId);
    expect(await r.ok('take.setEndState', { takeId, endState: ES })).toEqual({ takeId });
    expect(JSON.parse(rows(r, 'SELECT end_state_json AS j FROM take WHERE id = ?', takeId)[0]!['j'] as string)).toEqual({ ...ES, source: 'user' });
    const d = await r.ok<{ endState: unknown }>('take.detail', { takeId }).catch(() => null);
    void d;
    await r.ok('take.setEndState', { takeId, endState: null });
    expect(rows(r, 'SELECT end_state_json AS j FROM take WHERE id = ?', takeId)[0]).toEqual({ j: null });
  });

  it('refuses an image take (not_shot_video), a take without video (no_video) and an unknown take', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    exec(r, "INSERT INTO card (id,node_id,kind) VALUES ('cst','n1','studio')");
    const img = addTake(r, 'cst', 'image-model');
    const a = await r.call('take.setEndState', { takeId: img, endState: ES });
    expect(!a.ok && a.error.code === 'invalid_request' && a.error.message.startsWith('not_shot_video:')).toBe(true);
    const noVideo = addTake(r, cardId, 'seedance-2.5');
    const b = await r.call('take.setEndState', { takeId: noVideo, endState: ES });
    expect(!b.ok && b.error.code === 'invalid_request' && b.error.message.startsWith('no_video:')).toBe(true);
    const c = await r.call('take.setEndState', { takeId: ulid(), endState: ES });
    expect(!c.ok && c.error.code).toBe('invalid_request');
    expect(rows(r, 'SELECT COUNT(*) AS n FROM take WHERE end_state_json IS NOT NULL')[0]).toEqual({ n: 0 });
  });

  const chainSeed = (r: Rig, approve: boolean) => {
    const { cardId } = r.seed();
    const takeId = addTake(r, cardId, 'seedance-2.5');
    withVideo(r, takeId);
    if (approve) exec(r, 'UPDATE take SET approved_at = 1 WHERE id = ?', takeId);
    exec(r, "INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,chain_prev) VALUES ('sh3','s1','b','SH04',4,'{}',1)");
    exec(r, "INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES ('st3',?,'shot','sh3','shot','confirmed',1)", r.projectId);
    return takeId;
  };
  const st3 = (r: Rig) => rows(r, "SELECT status FROM stage_record WHERE id = 'st3'")[0]!['status'];

  it('CT-09 an end-state change on the approved take marks the next shot needs_review', async () => {
    const r = await boot();
    const takeId = chainSeed(r, true);
    await r.ok('take.setEndState', { takeId, endState: ES });
    expect(st3(r)).toBe('needs_review');
  });

  it('CT-09 nothing is marked with carryContinuity off or on a non-approved take', async () => {
    const r = await boot();
    const takeId = chainSeed(r, true);
    await r.ok('project.setCarryContinuity', { on: false });
    await r.ok('take.setEndState', { takeId, endState: ES });
    expect(st3(r)).toBe('confirmed');
    const r2 = await boot('Gen2');
    const t2 = chainSeed(r2, false);
    await r2.ok('take.setEndState', { takeId: t2, endState: ES });
    expect(st3(r2)).toBe('confirmed');
  });
});
