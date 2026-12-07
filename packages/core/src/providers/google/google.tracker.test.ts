// An image take with each Gemini manifest reaches `ready` through the engine's adapter registry (V18-T03).
// Pattern: tracker.module.test.ts "Tracker sync arm (Seedream)". Provider traffic is the MockAgent fake; no network.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MockAgent } from 'undici';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope, type ModelManifest } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { createDownloader } from '../../storage/download';
import { createTracker, type Tracker } from '../../tracker/tracker.module';
import adaptersModule from '../adapters.module';
import { createGeminiImageAdapter, GEMINI_FLASH_SLOTS, GEMINI_PRO_SLOTS } from './adapter';
import { createGeminiClient } from './client';
import googleModule from './google.module';
import { manifest as flash } from './models/gemini-3-1-flash-image';
import { manifest as pro } from './models/gemini-3-pro-image';
import { manifest as nano } from './models/gemini-nano-banana-2-1';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fxDir = resolve(__dirname, '../../../test/fixtures/google');
const body = (dir: string) => (JSON.parse(readFileSync(join(fxDir, dir, 'success.json'), 'utf8')) as { response: { body: object } }).response.body;
let dir: string;
const engines: Engine[] = [];
const trackers: Tracker[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-gtrk-'))));
afterEach(async () => {
  for (const t of trackers.splice(0)) t.stop();
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function rig() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 1_000_000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  let adapterFor!: (id: string) => unknown;
  let catalog!: { get(id: string): ModelManifest | undefined };
  // Registers the same family the google module does, but over a MockAgent client; resolved through ctx.get('adapters').
  const slots = new Map([[pro.id, GEMINI_PRO_SLOTS], [flash.id, GEMINI_FLASH_SLOTS], [nano.id, GEMINI_FLASH_SLOTS]]);
  const fakeGoogle = defineModule({
    id: 'google-fake',
    dependsOn: ['adapters', 'project'],
    init(c) {
      projects = c.get('projects');
      c.provide('credentials', fakeCredentials() as never);
      const client = createGeminiClient({ secrets: { get: async () => 'placeholder-key' }, dispatcher: agent });
      c.get('adapters').register('google', { families: { 'gemini-image': (m) => createGeminiImageAdapter(m, client, { slots: slots.get(m.id)! }) } });
      adapterFor = (id) => c.get('adapters').for(id);
      catalog = c.get('catalog');
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, adaptersModule, fakeGoogle],
  });
  engines.push(engine);
  const send = (type: string, payload: unknown) => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: 'app', type, payload, sentAt: 1 }));
    return id;
  };
  const wait = async (id: string): Promise<Result> => {
    for (let i = 0; i < 200; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error('no result');
  };
  const created = ((await wait(send('project.create', { name: 'Gtrk' }))) as Extract<Result, { ok: true }>).data as { id: string };
  await wait(send('project.open', { id: created.id }));
  const open: OpenProject = projects.current(created.id)!;
  open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}','A fox runs')").run();
    tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','sh1')").run();
  });
  const tracker = createTracker({
    now: () => 1_000_000,
    random: () => 0.5,
    timers,
    projects,
    catalog: { get: (id) => catalog.get(id) },
    adapterFor: adapterFor as never,
    settings: { get: () => ({}) as never, set: () => undefined },
    downloader: createDownloader(),
  });
  trackers.push(tracker);
  tracker.attach(open);
  const row = (sql: string, ...a: unknown[]) => open.db.sqlite.prepare(sql).get(...a) as Record<string, unknown> | undefined;
  return { open, tracker, row, pool: agent.get('https://generativelanguage.googleapis.com') };
}

describe('Gemini image takes through ctx.get("adapters")', () => {
  it.each([
    ['gemini-3-pro-image', pro],
    ['gemini-3-1-flash-image', flash],
    ['gemini-nano-banana-2-1', nano],
  ])('%s reaches ready', async (fxName, m) => {
    const r = await rig();
    const settings = Object.fromEntries(m.params.map((p) => [p.key, p.default]));
    const relPath = `scenes/S012_rooftop/SH03/takes/T01_std_2K_${m.id}.png`;
    const request = { prompt: 'A fox on a roof', modelId: m.id, provider: 'google', settings, relPath };
    const takeId = ulid();
    const attemptId = ulid();
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',1,0,'standard',?,'google',?,'waiting',1)").run(takeId, m.id, JSON.stringify(request));
      tx.sqlite.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES (?,?,1,'user','waiting',1)").run(attemptId, takeId);
    });
    r.pool.intercept({ path: `/v1beta${m.endpoint}`, method: 'POST' }).reply(200, body(fxName), { headers: { 'content-type': 'application/json' } });
    r.tracker.enqueue(r.open.id, attemptId);
    for (let i = 0; i < 400 && r.row('SELECT state FROM attempt WHERE id = ?', attemptId)?.['state'] !== 'ready'; i++) await new Promise((res) => setTimeout(res, 5));
    expect(r.row('SELECT state FROM attempt WHERE id = ?', attemptId)).toEqual({ state: 'ready' });
    const take = r.row('SELECT * FROM take WHERE id = ?', takeId)!;
    expect(take['status']).toBe('ready');
    expect(JSON.parse(String(take['usage_json']))).toMatchObject({ thoughtsTokenCount: 40 });
    expect(readFileSync(join(r.open.root, relPath)).equals(PNG)).toBe(true);
    expect(existsSync(join(r.open.root, `${relPath}.part`))).toBe(false);
  });

  it('the google module registers the gemini-image family for all three manifests', async () => {
    const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 1 }, timers: { setTimeout: () => ({}), clearTimeout: () => undefined }, transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined } } as unknown as HostPorts;
    let adapters!: { for(id: string): { mode: string } | undefined };
    const probe = defineModule({ id: 'sp', dependsOn: ['google'], init: (c) => void (adapters = c.get('adapters')) });
    const secret = defineModule({ id: 'sec', init: (c) => c.provide('secretStore', { get: async () => null } as never) });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud2'), projectsRoot: join(dir, 'p2'), resources: dir, temp: dir, migrations },
      host,
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, catalogModule, adaptersModule, secret, googleModule, probe],
    });
    engines.push(engine);
    for (const m of [pro, flash, nano]) expect(adapters.for(m.id)?.mode).toBe('sync');
  });
});
