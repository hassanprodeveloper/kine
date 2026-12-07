// Tracker.hold / Tracker.track (Task 1.33, Q-1-110): re-hold an unknown attempt's slot, put a matched job on the wheel.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MockAgent } from 'undici';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../test/fake-credentials';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import { kineError } from '../errors';
import { tagMeta } from '../providers/http';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import { manifest } from '../providers/byteplus/models/seedance-2-5';
import { manifest as seedream } from '../providers/byteplus/models/seedream-5-5';
import { createBytePlusClient } from '../providers/byteplus/client';
import { createSeedanceAdapter } from '../providers/byteplus/seedance';
import { createSeedreamAdapter } from '../providers/byteplus/seedream';
import type { ModelAdapter } from '../providers/types';
import { createDownloader } from '../storage/download';
import { clearResultUrls, getResultUrl } from './result-urls';
import { createTracker, type Tracker, type TrackerDeps } from './tracker.module';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
const SLOT = 'byteplus|seedance-2.5';
let dir: string;
const engines: Engine[] = [];
const trackers: Tracker[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-trk-'))));
afterEach(async () => {
  clearResultUrls();
  for (const t of trackers.splice(0)) t.stop();
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function rig(over: Partial<TrackerDeps> = {}) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 1_000_000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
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
  const created = ((await wait(send('project.create', { name: 'Trk' }, 'app'))) as Extract<Result, { ok: true }>).data as { id: string };
  await wait(send('project.open', { id: created.id }, 'app'));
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
    catalog: { get: (id) => [manifest, seedream].find((m) => m.id === id) },
    adapterFor: () => ({ getStatus: async () => new Map() }) as unknown as ModelAdapter,
    settings: { get: () => ({}) as never, set: () => undefined },
    downloader: createDownloader(),
    ...over,
  });
  trackers.push(tracker);
  tracker.attach(open);
  let n = 0;
  const seed = (state: string, o: { jobId?: string | null; submittedAt?: number | null } = {}) => {
    const takeId = ulid();
    const attemptId = ulid();
    n++;
    const request = { prompt: 'p', durationSec: 5, settings: { resolution: '720p' }, relPath: `scenes/x/T0${n}.mp4` };
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'standard','seedance-2.5','byteplus',?,?,1)").run(takeId, n, JSON.stringify(request), state);
      tx.sqlite.prepare('INSERT INTO attempt (id,take_id,number,trigger,state,created_at,submitted_at) VALUES (?,?,1,?,?,1,?)').run(attemptId, takeId, 'user', state, o.submittedAt ?? null);
      if (o.jobId !== undefined) tx.sqlite.prepare('INSERT INTO job (id,attempt_id,provider,model_id,idem_key,mode,submit_started_at,provider_job_id) VALUES (?,?,?,?,?,?,?,?)').run(ulid(), attemptId, 'byteplus', 'seedance-2.5', ulid(), 'async', 900_000, o.jobId);
    });
    return attemptId;
  };
  const call = async (type: string, payload: unknown): Promise<Result> => wait(send(type, payload, `project:${created.id}`));
  return { open, tracker, seed, call };
}

describe('Tracker.hold', () => {
  it('re-holds an unknown attempt slot once, release frees it, bad ids hold nothing', async () => {
    const r = await rig();
    const id = r.seed('unknown', { jobId: null });
    expect(r.tracker.hold(r.open.id, id)).toBe(true);
    expect(r.tracker.hold(r.open.id, id)).toBe(true); // idempotent
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
    r.tracker.release(id);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(0);
    expect(r.tracker.hold(r.open.id, ulid())).toBe(false);
    expect(r.tracker.hold(ulid(), id)).toBe(false);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(0);
  });
});

describe('in-flight count (V15-T05)', () => {
  it('reports the held-slot count to the host on every change, never twice in a row', async () => {
    const counts: number[] = [];
    const r = await rig({ onInFlight: (n) => void counts.push(n) });
    const a = r.seed('unknown', { jobId: null });
    const b = r.seed('unknown', { jobId: null });
    r.tracker.hold(r.open.id, a);
    r.tracker.hold(r.open.id, a);
    r.tracker.hold(r.open.id, b);
    r.tracker.release(a);
    r.tracker.release(a);
    r.tracker.release(b);
    expect(counts).toEqual([1, 2, 1, 0]);
  });
});

describe('Tracker.pause (H15)', () => {
  it('reports the offline reason while paused and clears it on resume', async () => {
    const r = await rig();
    expect(r.tracker.stats().pauseReason).toBeNull();
    r.tracker.pause('offline');
    expect(r.tracker.stats().pauseReason).toBe('offline');
    r.tracker.resume();
    expect(r.tracker.stats().pauseReason).toBeNull();
  });
});

describe('Tracker.track', () => {
  it('puts a generating job on the wheel and holds its slot; a second call is a no-op', async () => {
    const r = await rig();
    const id = r.seed('generating', { jobId: 'cgt-1', submittedAt: 900_000 });
    expect(r.tracker.track(r.open.id, id)).toBe(true);
    expect(r.tracker.stats()).toMatchObject({ polling: 1 });
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
    expect(r.tracker.track(r.open.id, id)).toBe(false);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
  });

  it('keeps the slot an unknown attempt already held (no double hold)', async () => {
    const r = await rig();
    const id = r.seed('generating', { jobId: 'cgt-2', submittedAt: 900_000 });
    r.tracker.hold(r.open.id, id);
    expect(r.tracker.track(r.open.id, id)).toBe(true);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
  });

  it('returns false and holds nothing when the job row is incomplete or the project is unknown', async () => {
    const r = await rig();
    expect(r.tracker.track(r.open.id, r.seed('generating', { jobId: null, submittedAt: 900_000 }))).toBe(false);
    expect(r.tracker.track(r.open.id, r.seed('generating'))).toBe(false);
    expect(r.tracker.track(ulid(), ulid())).toBe(false);
    expect(r.tracker.stats()).toMatchObject({ polling: 0 });
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(0);
  });
});

// ---- sync arm (Task 2.05, Q-2-47) ----
const SD_SLOT = 'byteplus|seedream-5.5';
const IMAGES = { path: '/api/v3/images/generations', method: 'POST' as const };
const RESULT = 'https://result.example.invalid';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fxBody = (name: string): { response: { body: object } } => JSON.parse(readFileSync(join(__dirname, '../../test/fixtures/byteplus/seedream-5.5', `${name}.json`), 'utf8')) as { response: { body: object } };
const urlBody = (n: number) => ({ ...(fxBody('submit-ok-url').response.body as { data: object[] }), data: [{ url: `${RESULT}/seedream/placeholder-${n}.png`, size: '2560x1440' }] });

async function syncRig(clock: { t: number } = { t: 1_000_000 }, extra: Partial<TrackerDeps> = {}) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const secrets = { get: async () => 'placeholder-key' };
  const adapter = createSeedreamAdapter(seedream, createBytePlusClient({ secrets, dispatcher: agent }), { now: () => clock.t, secrets });
  const r = await rig({ now: () => clock.t, adapterFor: (id) => (id === seedream.id ? adapter : undefined), downloadDispatcher: agent, ...extra });
  let n = 100;
  const seedSync = (o: { relPath?: string; assetRole?: string | null } = {}) => {
    const takeId = ulid();
    const attemptId = ulid();
    n++;
    const settings = { ...Object.fromEntries(seedream.params.map((p) => [p.key, p.default])), size: '2560x1440' };
    const request = { prompt: 'Character sheet of Ali', modelId: seedream.id, provider: 'byteplus', settings, relPath: o.relPath ?? `sheets/characters/ali/look-${n}/sheet_v01.png`, ...(o.assetRole === null ? {} : { assetRole: o.assetRole ?? 'sheet' }) };
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'standard','seedream-5.5','byteplus',?,'waiting',?)").run(takeId, n, JSON.stringify(request), clock.t);
      tx.sqlite.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES (?,?,1,'user','waiting',?)").run(attemptId, takeId, clock.t);
    });
    return { attemptId, takeId, relPath: request.relPath };
  };
  const row = (sql: string, ...a: unknown[]) => r.open.db.sqlite.prepare(sql).get(...a) as Record<string, unknown> | undefined;
  const settled = async (attemptId: string, state = 'ready') => {
    for (let i = 0; i < 400 && row('SELECT state FROM attempt WHERE id = ?', attemptId)?.state !== state; i++) await new Promise((res) => setTimeout(res, 5));
    expect(row('SELECT state FROM attempt WHERE id = ?', attemptId)?.state).toBe(state);
  };
  return { ...r, agent, pool: agent.get('https://ark.ap-southeast.bytepluses.com'), cdn: agent.get(RESULT), seedSync, row, settled, clock };
}

describe('Tracker sync arm (Seedream)', () => {
  it('url result: sheet take reaches ready under its sheet path, role from request_json.assetRole, slot held only during the call', async () => {
    const r = await syncRig();
    const a = r.seedSync();
    let slotDuringCall = -1;
    let slotDuringDownload = -1;
    r.pool.intercept(IMAGES).reply(200, () => ((slotDuringCall = r.tracker.stats().slotsInUse(SD_SLOT)), urlBody(1)));
    r.cdn.intercept({ path: '/seedream/placeholder-1.png', method: 'GET' }).reply(200, () => ((slotDuringDownload = r.tracker.stats().slotsInUse(SD_SLOT)), PNG), { headers: { 'content-length': String(PNG.length) } });
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId);

    expect(slotDuringCall).toBe(1);
    expect(slotDuringDownload).toBe(0);
    expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(0);
    const take = r.row('SELECT * FROM take WHERE id = ?', a.takeId)!;
    expect(take).toMatchObject({ status: 'ready' });
    const asset = r.row('SELECT * FROM asset WHERE id = ?', take['output_asset_id'])!;
    expect(asset).toMatchObject({ role: 'sheet', kind: 'image', rel_path: a.relPath, state: 'ready', origin: 'generated' });
    expect(readFileSync(join(r.open.root, a.relPath)).equals(PNG)).toBe(true);
    expect(existsSync(join(r.open.root, `${a.relPath}.part`))).toBe(false);
    expect(r.row('SELECT * FROM job WHERE attempt_id = ?', a.attemptId)).toMatchObject({ mode: 'sync', terminal: 1, provider_job_id: null });
    expect(JSON.parse(String(take['usage_json']))).toMatchObject({ generated_images: 1 });
    // the URL is remembered in memory (Q-2-25) and nowhere else
    expect(getResultUrl(String(asset['id']), r.clock.t)).toBe(`${RESULT}/seedream/placeholder-1.png`);
    const dump = JSON.stringify([r.row('SELECT * FROM job'), r.row('SELECT * FROM attempt'), r.row('SELECT * FROM take'), r.row('SELECT * FROM asset')]);
    expect(dump).not.toContain('result.example.invalid');
  });

  it('b64 result: committed through .part to the sheet path; no URL is remembered', async () => {
    const r = await syncRig();
    const a = r.seedSync();
    r.pool.intercept(IMAGES).reply(200, fxBody('submit-ok-b64').response.body);
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId);
    const take = r.row('SELECT * FROM take WHERE id = ?', a.takeId)!;
    expect(take['status']).toBe('ready');
    expect(r.row('SELECT * FROM asset WHERE id = ?', take['output_asset_id'])).toMatchObject({ role: 'sheet', state: 'ready', mime: 'image/png' });
    expect(readFileSync(join(r.open.root, a.relPath)).equals(PNG)).toBe(true);
    expect(getResultUrl(String(take['output_asset_id']), r.clock.t)).toBeNull();
    expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(0);
  });

  it('b64 result runs the downloader probe (ffprobe path) and stores the image size', async () => {
    const dl = createDownloader();
    dl.setProbe(async () => ({ width: 2560, height: 1440 }));
    const r = await syncRig({ t: 1_000_000 }, { downloader: dl });
    const a = r.seedSync();
    r.pool.intercept(IMAGES).reply(200, fxBody('submit-ok-b64').response.body);
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId);
    expect(r.row('SELECT width, height FROM asset WHERE rel_path = ?', a.relPath)).toEqual({ width: 2560, height: 1440 });
  });

  it("role defaults to 'take' when request_json has no assetRole", async () => {
    const r = await syncRig();
    const a = r.seedSync({ assetRole: null, relPath: 'scenes/S001_a/SH01/takes/T01_std_2K_seedream-5-5.png' });
    r.pool.intercept(IMAGES).reply(200, urlBody(2));
    r.cdn.intercept({ path: '/seedream/placeholder-2.png', method: 'GET' }).reply(200, PNG, { headers: { 'content-length': String(PNG.length) } });
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId);
    expect(r.row('SELECT role FROM asset WHERE rel_path = ?', a.relPath)).toEqual({ role: 'take' });
  });

  it('an unknown assetRole is not a valid saved request: nothing is submitted', async () => {
    const r = await syncRig();
    const a = r.seedSync({ assetRole: 'bogus' });
    r.tracker.enqueue(r.open.id, a.attemptId);
    expect(r.tracker.stats().queued).toBe(0);
    expect(r.tracker.stats().errors).toBe(1);
    expect(r.row('SELECT state FROM attempt WHERE id = ?', a.attemptId)).toEqual({ state: 'waiting' });
  });

  it('5 concurrent sheet jobs: 4 in flight, the 5th starts when a slot frees; all reach ready', async () => {
    const clock = { t: 1_000_000 };
    const r = await syncRig(clock);
    const attempts = [1, 2, 3, 4, 5].map(() => r.seedSync());
    let started = 0;
    let startedAtFifth = -1;
    const peak: number[] = [];
    for (let i = 1; i <= 5; i++) {
      r.pool.intercept(IMAGES).reply(200, () => {
        started++;
        peak.push(r.tracker.stats().slotsInUse(SD_SLOT));
        if (started === 5) startedAtFifth = r.tracker.stats().slotsInUse(SD_SLOT);
        clock.t += 1000; // lets the IPM bucket refill between calls
        return urlBody(10 + started);
      }).delay(40);
    }
    for (let i = 1; i <= 5; i++) r.cdn.intercept({ path: new RegExp(`/seedream/placeholder-1[1-5]\\.png`), method: 'GET' }).reply(200, PNG, { headers: { 'content-length': String(PNG.length) } });
    for (const a of attempts) r.tracker.enqueue(r.open.id, a.attemptId);
    await new Promise((res) => setTimeout(res, 15));
    expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(4);
    expect(started).toBeLessThanOrEqual(4);
    for (const a of attempts) await r.settled(a.attemptId);
    expect(started).toBe(5);
    expect(Math.max(...peak)).toBeLessThanOrEqual(4);
    expect(startedAtFifth).toBeLessThanOrEqual(4);
    expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(0);
  });

  it('a sync attempt that ends unknown releases its slot (no reconcile, Q-2-73)', async () => {
    const r = await syncRig();
    const a = r.seedSync();
    r.pool.intercept(IMAGES).reply(200, () => {
      return { data: [] }; // answered without an image: maybe billed, unknown
    });
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId, 'unknown');
    await vi.waitFor(() => expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(0));
    r.tracker.release(a.attemptId); // idempotent
    expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(0);
  });

  it('a timeout after send also ends unknown with the slot released', async () => {
    const r = await syncRig();
    const a = r.seedSync();
    r.pool.intercept(IMAGES).replyWithError(Object.assign(new Error('headers timeout'), { code: 'UND_ERR_HEADERS_TIMEOUT' }));
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId, 'unknown');
    await vi.waitFor(() => expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(0));
  });

  it('an async attempt that ends unknown keeps holding its slot (slice 1)', async () => {
    const agent = new MockAgent();
    agent.disableNetConnect();
    const secrets = { get: async () => 'placeholder-key' };
    const seedance = createSeedanceAdapter(manifest, createBytePlusClient({ secrets, dispatcher: agent }), { now: () => 1_000_000, secrets });
    const r = await rig({ adapterFor: (id) => (id === manifest.id ? seedance : undefined) });
    r.open.tx((tx) => {
      const request = { prompt: 'A fox runs', durationSec: 5, settings: { ...Object.fromEntries(manifest.params.map((p) => [p.key, p.default])), duration: 5 }, relPath: 'scenes/S012_rooftop/SH03/takes/T90.mp4' };
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES ('t90','c1',90,0,'standard','seedance-2.5','byteplus',?,'waiting',1)").run(JSON.stringify(request));
      tx.sqlite.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('a90','t90',1,'user','waiting',1)").run();
    });
    agent.get('https://ark.ap-southeast.bytepluses.com').intercept({ path: '/api/v3/contents/generations/tasks', method: 'POST' }).reply(200, { model: 'x' }); // no task id: unknown
    r.tracker.enqueue(r.open.id, 'a90');
    for (let i = 0; i < 400 && (r.open.db.sqlite.prepare("SELECT state FROM attempt WHERE id='a90'").get() as { state: string }).state !== 'unknown'; i++) await new Promise((res) => setTimeout(res, 5));
    expect((r.open.db.sqlite.prepare("SELECT state FROM attempt WHERE id='a90'").get() as { state: string }).state).toBe('unknown');
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
  });

  it('closing the project forgets its remembered result URLs (Q-2-73)', async () => {
    const r = await syncRig();
    const a = r.seedSync();
    r.pool.intercept(IMAGES).reply(200, urlBody(3));
    r.cdn.intercept({ path: '/seedream/placeholder-3.png', method: 'GET' }).reply(200, PNG, { headers: { 'content-length': String(PNG.length) } });
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId);
    const assetId = String(r.row('SELECT output_asset_id FROM take WHERE id = ?', a.takeId)!['output_asset_id']);
    await vi.waitFor(() => expect(getResultUrl(assetId, r.clock.t)).not.toBeNull());
    r.tracker.detach(r.open.id);
    expect(getResultUrl(assetId, r.clock.t)).toBeNull();
  });

  it('a provider rejection frees the slot and fails the take', async () => {
    const r = await syncRig();
    const a = r.seedSync();
    r.pool.intercept(IMAGES).reply(400, { error: { code: 'InvalidParameter', message: 'bad' } });
    r.tracker.enqueue(r.open.id, a.attemptId);
    await r.settled(a.attemptId, 'failed');
    expect(r.tracker.stats().slotsInUse(SD_SLOT)).toBe(0);
    expect(r.row('SELECT status FROM take WHERE id = ?', a.takeId)).toEqual({ status: 'failed' });
  });
});

describe('Generate drafts through the tracker (S4-T10, W21, C13)', () => {
  it('a fake provider receives the draft attempts in script order and the limiter holds the rest back', async () => {
    const created: string[] = [];
    const fake = {
      manifest,
      mode: 'async',
      validate: () => [],
      buildPayload: (req: { prompt: string; params: Record<string, unknown> }) => ({ prompt: req.prompt, resolution: req.params.resolution }),
      submit: async (p: { prompt: string; resolution: unknown }) => {
        created.push(`${p.prompt}@${String(p.resolution)}`);
        return { kind: 'accepted' as const, providerJobId: `job-${created.length}` };
      },
      getStatus: async () => new Map(),
    } as unknown as ModelAdapter;
    const clock = { t: 1_000_000 }; // fake clock: it never advances, so no slot frees and no token refills
    const r = await rig({ now: () => clock.t, adapterFor: () => fake });
    const nodeId = ulid();
    const order: Record<string, string> = {};
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES (?,'shots','scene:s1','shot:y','ready','none',1,1)").run(nodeId);
      for (const k of ['e', 'c', 'f', 'b', 'd']) {
        const shotId = ulid();
        order[shotId] = k;
        tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,'s1',?,?,5,'seedance-2.5','{}','{}',?)").run(shotId, k, `SH${k}`, `prompt-${k}`);
        tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,?,'shot_video',?)").run(ulid(), nodeId, shotId);
      }
    });
    await new Promise((res) => setTimeout(res, 30));
    expect(created).toEqual([]); // nothing is submitted until Generate drafts is pressed
    const res = await r.call('shots.generateDrafts', { shotsNodeId: nodeId });
    expect(res.ok ? 'ok' : JSON.stringify(res.error)).toBe('ok');
    for (let i = 0; i < 100 && created.length < 3; i++) await new Promise((w) => setTimeout(w, 5));
    await new Promise((w) => setTimeout(w, 50));
    // concurrencyDefault 3 (manifest): the first three in script order are submitted at 480p, the other two wait
    expect(created).toEqual(['prompt-b@480p', 'prompt-c@480p', 'prompt-d@480p']);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(3);
    const got = (r.open.db.sqlite.prepare('SELECT t.kind, a.state, c.shot_id FROM attempt a JOIN take t ON t.id = a.take_id JOIN card c ON c.id = t.card_id WHERE c.node_id = ?').all(nodeId) as { kind: string; state: string; shot_id: string }[])
      .map((x) => ({ kind: x.kind, state: x.state, shot: order[x.shot_id] }))
      .sort((p, q) => String(p.shot).localeCompare(String(q.shot)));
    expect(got).toEqual([
      { kind: 'draft', state: 'generating', shot: 'b' },
      { kind: 'draft', state: 'generating', shot: 'c' },
      { kind: 'draft', state: 'generating', shot: 'd' },
      { kind: 'draft', state: 'waiting', shot: 'e' },
      { kind: 'draft', state: 'waiting', shot: 'f' },
    ]);
  });
});

describe('studio.generate through the tracker (S5-T07, headless replacement for e2e, owner rule)', () => {
  it('a Studio image card goes from the command to Ready with a fake provider', async () => {
    const r = await syncRig();
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('studio1','studio','studio','studio','ready','none',1,1)").run();
    });
    r.pool.intercept(IMAGES).reply(200, urlBody(7));
    r.cdn.intercept({ path: '/seedream/placeholder-7.png', method: 'GET' }).reply(200, PNG, { headers: { 'content-length': String(PNG.length) } });
    const res = await r.call('studio.generate', { modality: 'image', modelId: seedream.id, prompt: 'a red fox', options: {}, references: [], refine: false });
    expect(res.ok ? 'ok' : JSON.stringify(res.error)).toBe('ok');
    const { takeIds } = (res as Extract<Result, { ok: true }>).data as { takeIds: string[] };
    expect(takeIds).toHaveLength(1);
    const attempt = r.row('SELECT id FROM attempt WHERE take_id = ?', takeIds[0])!;
    await r.settled(String(attempt['id']));
    expect(r.row('SELECT status, output_asset_id FROM take WHERE id = ?', takeIds[0])).toMatchObject({ status: 'ready' });
    expect(r.row('SELECT kind FROM card WHERE id = (SELECT card_id FROM take WHERE id = ?)', takeIds[0])).toEqual({ kind: 'studio' });
  });
});

// ---- per-provider pause (S6-T05, PV4) ----
describe('Tracker provider pause', () => {
  const mA = { ...manifest, id: 'fake-a', provider: 'pa' };
  const mB = { ...manifest, id: 'fake-b', provider: 'pb' };
  type Mode = 'ok' | 'quota_exhausted' | 'auth_invalid' | 'permission_denied';

  async function pauseRig() {
    const mode: Record<string, Mode> = { 'fake-a': 'ok', 'fake-b': 'ok' };
    const submitted: string[] = [];
    const paused = new Set<string>();
    const fake = (m: typeof mA): ModelAdapter =>
      ({
        manifest: m,
        mode: 'async',
        validate: () => [],
        buildPayload: () => ({ path: '/x', body: {} }),
        getStatus: async () => new Map(),
        submit: async () => {
          submitted.push(m.id);
          const code = mode[m.id]!;
          if (code !== 'ok') throw tagMeta(kineError(code, `fake ${code}`, { scope: 'provider', provider: m.provider, at: 1 }), { phase: 'after_send', status: code === 'permission_denied' ? 403 : 401 });
          return { kind: 'accepted', providerJobId: `job-${submitted.length}` };
        },
      }) as unknown as ModelAdapter;
    const adapters = new Map([[mA.id, fake(mA)], [mB.id, fake(mB)]]);
    const events: string[] = [];
    const r = await rig({
      catalog: { get: (id) => [mA, mB].find((m) => m.id === id) as never },
      adapterFor: (id) => adapters.get(id),
      pauses: { isPaused: (p) => paused.has(p), pause: (p, code) => void (paused.add(p), events.push(`${p}:${code}`)) },
    });
    let n = 0;
    const seedFor = (modelId: string, provider: string) => {
      const takeId = ulid();
      const attemptId = ulid();
      n++;
      const request = { prompt: 'p', settings: { resolution: '720p' }, relPath: `scenes/x/P0${n}.mp4` };
      r.open.tx((tx) => {
        tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'standard',?,?,?,'waiting',?)").run(takeId, 50 + n, modelId, provider, JSON.stringify(request), n);
        tx.sqlite.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES (?,?,1,'user','waiting',?)").run(attemptId, takeId, n);
      });
      return attemptId;
    };
    const attempt = (id: string) => r.open.db.sqlite.prepare('SELECT state, pause_reason, error_json FROM attempt WHERE id = ?').get(id) as { state: string; pause_reason: string | null; error_json: string | null };
    const until = async (cond: () => boolean) => {
      for (let i = 0; i < 400 && !cond(); i++) await new Promise((res) => setTimeout(res, 5));
    };
    const enqueue = (id: string) => r.tracker.enqueue(r.open.id, id);
    return { ...r, mode, submitted, paused, events, seedFor, attempt, until, enqueue };
  }

  it.each(['quota_exhausted', 'auth_invalid'] as const)('a %s error pauses only that provider; its attempt waits as provider_paused, not failed', async (code) => {
    const r = await pauseRig();
    r.mode['fake-a'] = code;
    const a1 = r.seedFor('fake-a', 'pa');
    r.enqueue(a1);
    await r.until(() => r.attempt(a1).pause_reason === 'provider_paused');
    expect(r.attempt(a1)).toMatchObject({ state: 'waiting', pause_reason: 'provider_paused', error_json: null });
    expect(r.events).toEqual([`pa:${code}`]);
    expect(r.open.db.sqlite.prepare('SELECT COUNT(*) AS n FROM job').get()).toEqual({ n: 0 });
    // Another provider's attempt still submits; the paused provider's next attempt is held without a submit.
    const b1 = r.seedFor('fake-b', 'pb');
    const a2 = r.seedFor('fake-a', 'pa');
    r.enqueue(b1);
    r.enqueue(a2);
    await r.until(() => r.attempt(b1).state === 'generating' && r.attempt(a2).pause_reason === 'provider_paused');
    expect(r.attempt(b1).state).toBe('generating');
    expect(r.attempt(a2)).toMatchObject({ state: 'waiting', pause_reason: 'provider_paused' });
    expect(r.submitted).toEqual(['fake-a', 'fake-b']); // a2 never reached the provider
  });

  it('permission_denied fails that attempt and pauses nothing', async () => {
    const r = await pauseRig();
    r.mode['fake-a'] = 'permission_denied';
    const a1 = r.seedFor('fake-a', 'pa');
    r.enqueue(a1);
    await r.until(() => r.attempt(a1).state === 'failed');
    expect(r.attempt(a1)).toMatchObject({ state: 'failed', pause_reason: null });
    expect(r.events).toEqual([]);
  });

  it('releaseProvider frees that provider only, in script order, and creates no attempt', async () => {
    const r = await pauseRig();
    r.paused.add('pa');
    const ids = [r.seedFor('fake-a', 'pa'), r.seedFor('fake-a', 'pa'), r.seedFor('fake-b', 'pb')];
    r.enqueue(ids[0]!);
    r.enqueue(ids[1]!);
    await r.until(() => r.attempt(ids[0]!).pause_reason === 'provider_paused' && r.attempt(ids[1]!).pause_reason === 'provider_paused');
    expect(r.submitted).toEqual([]);
    const before = r.open.db.sqlite.prepare('SELECT COUNT(*) AS n FROM attempt').get();
    r.paused.delete('pa');
    expect(r.tracker.releaseProvider('pa')).toBe(2);
    await r.until(() => r.attempt(ids[1]!).state === 'generating');
    expect(r.attempt(ids[0]!).state).toBe('generating');
    expect(r.submitted).toEqual(['fake-a', 'fake-a']);
    expect(r.open.db.sqlite.prepare('SELECT COUNT(*) AS n FROM attempt').get()).toEqual(before);
    expect(r.tracker.releaseProvider('pa')).toBe(0);
  });
});

describe('notification.raised (V14-T08)', () => {
  it('eight drafts of one scene ready in one window raise one drafts_ready; a later one raises a second; the notifier gets both', async () => {
    const cbs: (() => void)[] = [];
    const timers: Timers = { setTimeout: (cb) => (cbs.push(cb), cbs.length), clearTimeout: () => undefined };
    const notified: unknown[] = [];
    const r = await rig({ timers, notifier: { notify: (e) => void notified.push(e) } });
    const ready = (n: number) => {
      const id = ulid();
      r.open.tx((tx) => {
        tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'draft','seedance-2.5','byteplus','{}','ready',1)").run(id, 100 + n);
        r.open.events.emit([{ type: 'take.upserted', entityId: id, data: { status: 'ready' } }]);
      });
    };
    const raised = () => (r.open.db.sqlite.prepare("SELECT payload_json AS data_json FROM event WHERE type = 'notification.raised'").all() as { data_json: string }[]).map((x) => JSON.parse(x.data_json));
    for (let i = 0; i < 8; i++) ready(i);
    expect(raised()).toEqual([]);
    cbs.shift()!();
    expect(raised()).toEqual([expect.objectContaining({ kind: 'drafts_ready', body: 'Scene 12: 8 drafts ready for review', target: { projectId: r.open.id, sceneId: 's1' } })]);
    ready(9);
    cbs.shift()!();
    expect(raised()).toHaveLength(2);
    expect(notified).toHaveLength(2);
  });
});
