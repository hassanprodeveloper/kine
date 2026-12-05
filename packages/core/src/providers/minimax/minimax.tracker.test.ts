// A shot video take on minimax-h3 reaches `ready` through the engine's adapter registry (V18-T06): submit, poll, download.
// Provider traffic is the MockAgent fake; no network. Timers are manual so the poll wheel runs without waiting.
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
import { createMinimaxAdapter } from './adapter';
import { createMinimaxClient, MINIMAX_BASE_URL } from './client';
import minimaxModule from './minimax.module';
import { manifest as h3 } from './models/minimax-h3';
import { manifest as h3max } from './models/minimax-h3-max';
import { createMinimaxTasks } from './tasks';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
const MP4 = Buffer.from('placeholder-mp4-bytes');
const fxDir = resolve(__dirname, '../../../test/fixtures/minimax/_tasks');
const body = (name: string) => (JSON.parse(readFileSync(join(fxDir, `${name}.json`), 'utf8')) as { response: { body: object } }).response.body;
let dir: string;
const engines: Engine[] = [];
const trackers: Tracker[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-mmtrk-'))));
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
  const clock = { t: 1_000_000 };
  const pending = new Map<number, () => void>();
  let nextTimer = 1;
  const timers: Timers = { setTimeout: (cb) => (pending.set(nextTimer, cb), nextTimer++), clearTimeout: (h) => void pending.delete(h as number) };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => clock.t }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  let adapterFor!: (id: string) => unknown;
  let catalog!: { get(id: string): ModelManifest | undefined };
  // Registers the same family the minimax module does, but over a MockAgent client; resolved through ctx.get('adapters').
  const fakeMinimax = defineModule({
    id: 'minimax-fake',
    dependsOn: ['adapters', 'project'],
    init(c) {
      projects = c.get('projects');
      c.provide('credentials', fakeCredentials() as never);
      const client = createMinimaxClient({ secrets: { get: async () => 'placeholder-key' }, dispatcher: agent, now: () => clock.t });
      const tasks = createMinimaxTasks(client, { now: () => clock.t });
      c.get('adapters').register('minimax', { families: { minimax: (m) => createMinimaxAdapter(m, tasks, { now: () => clock.t }) }, poll: { qps: 2, idsPerCall: 20 } });
      adapterFor = (id) => c.get('adapters').for(id);
      catalog = c.get('catalog');
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, adaptersModule, fakeMinimax],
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
  const created = ((await wait(send('project.create', { name: 'Mmtrk' }))) as Extract<Result, { ok: true }>).data as { id: string };
  await wait(send('project.open', { id: created.id }));
  const open: OpenProject = projects.current(created.id)!;
  open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('sh1','s1','a','SH03',5,'minimax-h3','{}','{}','A fox runs')").run();
    tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','sh1')").run();
  });
  const tracker = createTracker({
    now: () => clock.t,
    random: () => 0.5,
    timers,
    projects,
    catalog: { get: (id) => catalog.get(id) },
    adapterFor: adapterFor as never,
    pollSettingsFor: (p) => (p === 'minimax' ? { qps: 2, idsPerCall: 20 } : undefined),
    settings: { get: () => ({}) as never, set: () => undefined },
    downloader: createDownloader(),
    downloadDispatcher: agent,
  });
  trackers.push(tracker);
  tracker.attach(open);
  const row = (sql: string, ...a: unknown[]) => open.db.sqlite.prepare(sql).get(...a) as Record<string, unknown> | undefined;
  /** Fires every armed timer after moving the clock ten minutes on, so the next poll is always due. */
  const advance = () => {
    clock.t += 600_000;
    const cbs = [...pending.values()];
    pending.clear();
    for (const cb of cbs) cb();
  };
  return { open, tracker, row, advance, pool: agent.get(MINIMAX_BASE_URL), cdn: agent.get('https://result.example.invalid') };
}

describe('MiniMax video takes through ctx.get("adapters")', () => {
  it('minimax-h3 reaches ready: submit, queued, running, succeeded, download', async () => {
    const r = await rig();
    const settings = Object.fromEntries(h3.params.map((p) => [p.key, p.default]));
    const relPath = 'scenes/S012_rooftop/SH03/takes/T01_std_768P_minimax-h3.mp4';
    const request = { prompt: 'A fox on a roof', modelId: h3.id, provider: 'minimax', durationSec: 5, settings, relPath };
    const takeId = ulid();
    const attemptId = ulid();
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',1,0,'standard',?,'minimax',?,'waiting',1)").run(takeId, h3.id, JSON.stringify(request));
      tx.sqlite.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES (?,?,1,'user','waiting',1)").run(attemptId, takeId);
    });
    let submitted: { model?: string; content?: Array<{ type: string }> } = {};
    r.pool.intercept({ path: h3.endpoint, method: 'POST' }).reply((o) => {
      submitted = JSON.parse(String(o.body));
      return { statusCode: 200, data: JSON.stringify(body('submit-ok')), responseOptions: { headers: { 'content-type': 'application/json' } } };
    });
    const status = '/v2/query/video_generation/mm-task-1';
    const json = { headers: { 'content-type': 'application/json' } };
    r.pool.intercept({ path: status, method: 'GET' }).reply(200, body('status-queued'), json);
    r.pool.intercept({ path: status, method: 'GET' }).reply(200, body('status-running'), json);
    r.pool.intercept({ path: status, method: 'GET' }).reply(200, body('status-succeeded'), json);
    r.cdn.intercept({ path: '/mm/video-1.mp4', method: 'GET' }).reply(200, MP4, { headers: { 'content-length': String(MP4.length) } });
    r.tracker.enqueue(r.open.id, attemptId);
    for (let i = 0; i < 400 && r.row('SELECT state FROM attempt WHERE id = ?', attemptId)?.['state'] !== 'ready'; i++) {
      r.advance();
      await new Promise((res) => setTimeout(res, 5));
    }
    expect(r.row('SELECT state FROM attempt WHERE id = ?', attemptId)).toEqual({ state: 'ready' });
    expect(submitted.model).toBe('MiniMax-H3');
    expect(submitted.content?.map((c) => c.type)).toEqual(['text']);
    expect(r.row('SELECT provider_job_id FROM job WHERE attempt_id = ?', attemptId)).toEqual({ provider_job_id: 'mm-task-1' });
    const take = r.row('SELECT * FROM take WHERE id = ?', takeId)!;
    expect(take['status']).toBe('ready');
    expect(JSON.parse(String(take['usage_json']))).toMatchObject({ total_tokens: 1200 });
    expect(readFileSync(join(r.open.root, relPath)).equals(MP4)).toBe(true);
    expect(existsSync(join(r.open.root, `${relPath}.part`))).toBe(false);
  });

  it('the minimax module registers the minimax family for both manifests, async, polling 2 QPS x 20 ids', async () => {
    const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 1 }, timers: { setTimeout: () => ({}), clearTimeout: () => undefined }, transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined } } as unknown as HostPorts;
    let adapters!: { for(id: string): { mode: string; cancel?: unknown } | undefined; pollSettings(p: string): unknown };
    const probe = defineModule({ id: 'sp', dependsOn: ['minimax'], init: (c) => void (adapters = c.get('adapters')) });
    const secret = defineModule({ id: 'sec', init: (c) => c.provide('secretStore', { get: async () => null } as never) });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud2'), projectsRoot: join(dir, 'p2'), resources: dir, temp: dir, migrations },
      host,
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, catalogModule, adaptersModule, secret, minimaxModule, probe],
    });
    engines.push(engine);
    for (const m of [h3, h3max]) {
      expect(adapters.for(m.id)?.mode).toBe('async');
      expect(typeof adapters.for(m.id)?.cancel).toBe('function');
    }
    expect(adapters.pollSettings('minimax')).toEqual({ qps: 2, idsPerCall: 20 });
  });
});
