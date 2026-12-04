// GPT Image through the tracker's sync arm (V18-T02; pattern: tracker.module.test.ts "Tracker sync arm (Seedream)").
// The HTTP fake is a MockAgent; adapters come from the engine's registry (`ctx.get('adapters')`).
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MockAgent } from 'undici';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, SecretStore, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { createDownloader } from '../../storage/download';
import { clearResultUrls } from '../../tracker/result-urls';
import { createTracker, type Tracker } from '../../tracker/tracker.module';
import adaptersModule from '../adapters.module';
import type { AdapterRegistry } from '../adapters';
import { createGptImageAdapter } from './adapter';
import { createOpenAiClient, OPENAI_BASE_URL } from './client';
import { manifest } from './models/gpt-image-2-5-flare';
import openaiModule from './openai.module';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const okBody = JSON.parse(readFileSync(join(__dirname, '../../../test/fixtures/openai', manifest.id, 'submit-ok-b64.json'), 'utf8')) as { response: { body: object } };
const SLOT = `openai|${manifest.id}`;
const GEN = { path: '/v1/images/generations', method: 'POST' as const };

let dir: string;
const engines: Engine[] = [];
const trackers: Tracker[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-oa-'))));
afterEach(async () => {
  clearResultUrls();
  for (const t of trackers.splice(0)) t.stop();
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function rig() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 1_000_000 }, timers, transport } as unknown as HostPorts;
  const agent = new MockAgent();
  agent.disableNetConnect();
  let projects!: ProjectService;
  let adapters!: AdapterRegistry;
  const secretStore: SecretStore = { get: async () => 'placeholder-key' } as SecretStore;
  // Registers the openai family on the engine's registry with a MockAgent client (the module's own client has no dispatcher seam).
  const probe = defineModule({
    id: 'probe',
    dependsOn: ['project', 'adapters'],
    init: (c) => {
      projects = c.get('projects');
      adapters = c.get('adapters');
      c.provide('credentials', fakeCredentials() as never);
      const client = createOpenAiClient({ secrets: secretStore, dispatcher: agent });
      adapters.register('openai', { families: { 'gpt-image': (m) => createGptImageAdapter(m, client, { now: () => 1_000_000 }) } });
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, adaptersModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (type: string, payload: unknown, stream: string) => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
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
  const created = ((await wait(send('project.create', { name: 'Oa' }, 'app'))) as Extract<Result, { ok: true }>).data as { id: string };
  await wait(send('project.open', { id: created.id }, 'app'));
  const open: OpenProject = projects.current(created.id)!;
  open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}','A fox runs')").run();
    tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','sh1')").run();
  });
  const dl = createDownloader();
  dl.setProbe(async () => ({ width: 1024, height: 1024 }));
  const tracker = createTracker({
    now: () => 1_000_000,
    random: () => 0.5,
    timers,
    projects,
    catalog: { get: (id) => (id === manifest.id ? manifest : undefined) },
    adapterFor: (id) => adapters.for(id),
    settings: { get: () => ({}) as never, set: () => undefined },
    downloader: dl,
  });
  trackers.push(tracker);
  tracker.attach(open);
  let n = 0;
  const seed = (assetRole: string, relPath: string) => {
    const takeId = ulid();
    const attemptId = ulid();
    n++;
    const settings = { ...Object.fromEntries(manifest.params.map((p) => [p.key, p.default])), size: '1024x1024' };
    const request = { prompt: 'A fox on a roof', modelId: manifest.id, provider: 'openai', settings, relPath, assetRole };
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'standard',?,'openai',?,'waiting',?)").run(takeId, n, manifest.id, JSON.stringify(request), 1_000_000);
      tx.sqlite.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES (?,?,1,'user','waiting',?)").run(attemptId, takeId, 1_000_000);
    });
    return { attemptId, takeId, relPath };
  };
  const row = (sql: string, ...a: unknown[]) => open.db.sqlite.prepare(sql).get(...a) as Record<string, unknown> | undefined;
  const settled = async (attemptId: string, state = 'ready') => {
    for (let i = 0; i < 400 && row('SELECT state FROM attempt WHERE id = ?', attemptId)?.state !== state; i++) await new Promise((res) => setTimeout(res, 5));
    expect(row('SELECT state FROM attempt WHERE id = ?', attemptId)?.state).toBe(state);
  };
  return { open, tracker, adapters, pool: agent.get(OPENAI_BASE_URL.replace('/v1', '')), seed, row, settled };
}

describe('GPT Image through the tracker sync arm', () => {
  it('resolves through ctx.get("adapters") as a sync adapter', async () => {
    const r = await rig();
    expect(r.adapters.for(manifest.id)?.mode).toBe('sync');
  });

  it.each([
    ['keyframe', 'scenes/S012_rooftop/SH03/keyframes/kf_v01.png'],
    ['sheet', 'sheets/characters/ali/look-1/sheet_v01.png'],
  ])('a %s take reaches ready with an image asset (b64, slot held only during the call)', async (role, relPath) => {
    const r = await rig();
    const a = r.seed(role, relPath);
    let slot = -1;
    let body: Record<string, unknown> = {};
    r.pool.intercept(GEN).reply((o) => ((slot = r.tracker.stats().slotsInUse(SLOT)), (body = JSON.parse(String(o.body))), { statusCode: 200, data: JSON.stringify(okBody.response.body), responseOptions: { headers: { 'content-type': 'application/json' } } }));
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId);
    expect(slot).toBe(1);
    expect(body).toMatchObject({ model: manifest.providerModelId, n: 1, size: '1024x1024' });
    expect(body).not.toHaveProperty('seed');
    const take = r.row('SELECT * FROM take WHERE id = ?', a.takeId)!;
    expect(take['status']).toBe('ready');
    expect(r.row('SELECT * FROM asset WHERE id = ?', take['output_asset_id'])).toMatchObject({ role, kind: 'image', rel_path: relPath, state: 'ready', origin: 'generated', mime: 'image/png' });
    expect(readFileSync(join(r.open.root, relPath)).equals(PNG)).toBe(true);
    expect(existsSync(join(r.open.root, `${relPath}.part`))).toBe(false);
    expect(JSON.parse(String(take['usage_json']))).toMatchObject({ output_tokens: 1056 });
    expect(r.row('SELECT * FROM job WHERE attempt_id = ?', a.attemptId)).toMatchObject({ mode: 'sync', terminal: 1, provider_job_id: null });
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(0);
  });
});

describe('openaiModule registration', () => {
  it('registers the gpt-image family on the adapters registry', async () => {
    const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 1 }, timers: { setTimeout: () => ({}), clearTimeout: () => undefined }, transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined } } as unknown as HostPorts;
    let adapters!: AdapterRegistry;
    const probe = defineModule({
      id: 'probe2',
      dependsOn: ['adapters', 'openai'],
      init: (c) => {
        adapters = c.get('adapters');
      },
    });
    const secretStore = defineModule({ id: 'secrets-fake', init: (c) => c.provide('secretStore', { get: async () => null } as SecretStore) });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud2'), projectsRoot: join(dir, 'p2'), resources: dir, temp: dir, migrations },
      host,
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, catalogModule, adaptersModule, secretStore, openaiModule, probe],
    });
    engines.push(engine);
    for (const id of ['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare']) expect(adapters.for(id)?.mode).toBe('sync');
    expect(adapters.pollSettings('openai')).toBeUndefined();
  });
});
