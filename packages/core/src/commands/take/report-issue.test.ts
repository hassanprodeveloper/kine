// take.reportIssue (DL-99 (1)): stores the user's note on a take with the card kind, model and subjects.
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

describe('take.reportIssue', () => {
  it('is registered on the project stream with schemas', () => {
    expect(discoverCommands().get('take.reportIssue')?.stream).toBe('project');
    expect(commandSchemas['take.reportIssue']).toBeDefined();
  });

  it('stores a shot_video take issue with its model, subjects from shot_look, pin and no category', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    exec(r, "INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1')");
    exec(r, "INSERT INTO look (id,subject_id,name,slug) VALUES ('l1','sb1','Day','day')");
    exec(r, "INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,'sb1','l1')", shotId);
    const takeId = addTake(r, cardId, 'seedance-2.5');
    const { issueId } = await r.ok<{ issueId: string }>('take.reportIssue', { takeId, note: 'hand has six fingers', pin: { frameMs: 400 } });
    expect(rows(r, 'SELECT * FROM issue WHERE id = ?', issueId)[0]).toMatchObject({
      take_id: takeId, card_kind: 'shot_video', model_id: 'seedance-2.5', subject_ids_json: '["sb1"]', source: 'user', note: 'hand has six fingers',
      pin_json: '{"frameMs":400}', category: null, severity: null, likely_cause: null, created_at: 5000,
    });
  });

  it('stores a sheet take issue with the look subject and the right card kind', async () => {
    const r = await boot();
    r.seed();
    exec(r, "INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1')");
    exec(r, "INSERT INTO look (id,subject_id,name,slug) VALUES ('l1','sb1','Day','day')");
    exec(r, "INSERT INTO card (id,node_id,kind,look_id) VALUES ('cs','n1','sheet','l1')");
    const takeId = addTake(r, 'cs', 'image-model');
    const { issueId } = await r.ok<{ issueId: string }>('take.reportIssue', { takeId, note: 'wrong coat' });
    expect(rows(r, 'SELECT card_kind, model_id, subject_ids_json, pin_json FROM issue WHERE id = ?', issueId)[0]).toEqual({
      card_kind: 'sheet', model_id: 'image-model', subject_ids_json: '["sb1"]', pin_json: null,
    });
  });

  it('stores a studio take issue with no subjects and a null model for an imported take', async () => {
    const r = await boot();
    r.seed();
    exec(r, "INSERT INTO card (id,node_id,kind) VALUES ('cst','n1','studio')");
    const takeId = addTake(r, 'cst', null);
    const { issueId } = await r.ok<{ issueId: string }>('take.reportIssue', { takeId, note: 'blurry' });
    expect(rows(r, 'SELECT card_kind, model_id, subject_ids_json FROM issue WHERE id = ?', issueId)[0]).toEqual({ card_kind: 'studio', model_id: null, subject_ids_json: '[]' });
  });

  it('refuses an unknown take and stores nothing', async () => {
    const r = await boot();
    r.seed();
    const res = await r.call('take.reportIssue', { takeId: ulid(), note: 'x' });
    expect(res.ok).toBe(false);
    expect(rows(r, 'SELECT COUNT(*) AS n FROM issue')[0]).toEqual({ n: 0 });
  });
});
