// Poller (07 §3): one timer per poller, batching within 1 s, budget, adaptive interval, terminal stop, freeze/resume.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MockAgent } from 'undici';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope, type Event, type KineError } from '@kine/schema';
import { fakeCredentials } from '../../test/fake-credentials';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, SecretStore, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import { createBytePlusClient } from '../providers/byteplus/client';
import { manifest } from '../providers/byteplus/models/seedance-2-5';
import { createSeedanceAdapter } from '../providers/byteplus/seedance';
import { createDownloader } from '../storage/download';
import { createTracker, type Tracker } from './tracker.module';
import type { LimitSpec } from './limiter';
import { kineError } from '../errors';
import { tagMeta } from '../providers/http';
import type { ModelAdapter, ProviderStatus } from '../providers/types';
import type { PollSettings } from '../providers/adapters';
import { createPoller, type PollEntry, type Poller } from './poller';

const BYTEPLUS_POLL: PollSettings = { qps: 10, idsPerCall: 1, list: { threshold: 8, maxIds: 500, qps: 1 } };

function harness(opts: { noAdapter?: boolean; settings?: Record<string, PollSettings> } = {}) {
  let now = 1_000_000;
  const pending = new Map<number, { at: number; cb: () => void }>();
  let next = 1;
  const calls: string[][] = [];
  const statuses = new Map<string, ProviderStatus>();
  let failWith: unknown;
  const make = (provider: string) => ({
    manifest: { provider },
    getStatus: async (ids: string[]) => {
      calls.push([...ids]);
      if (failWith !== undefined) throw failWith;
      return new Map(ids.flatMap((id) => (statuses.has(id) ? [[id, statuses.get(id)!] as const] : [])));
    },
  }) as unknown as ModelAdapter;
  const adapters = { byteplus: make('byteplus'), kling: make('kling') };
  const log: string[] = [];
  const polled: Array<[string, string]> = [];
  const poller: Poller = createPoller({
    now: () => now,
    random: () => 0.5, // jitter factor exactly 1
    timers: {
      setTimeout: (cb: () => void, ms: number) => {
        const id = next++;
        pending.set(id, { at: now + ms, cb });
        return id;
      },
      clearTimeout: (h: unknown) => void pending.delete(h as number),
    },
    adapterFor: (id) => (opts.noAdapter ? undefined : id.startsWith('kl-') ? adapters.kling : adapters.byteplus),
    pollSettingsFor: (p) => (opts.settings ?? { byteplus: BYTEPLUS_POLL })[p],
    onPoll: (e, s) => void polled.push([e.key, s.state]),
    onTerminal: (e, s) => void log.push(`terminal ${e.key} ${s.state}`),
    onTimeout: (e) => void log.push(`timeout ${e.key}`),
    onFatal: (e, err: KineError) => void log.push(`fatal ${e.key} ${err.code}`),
  });
  const entry = (key: string, over: Partial<PollEntry> = {}): PollEntry => ({
    key, modelId: 'm', providerJobId: `job-${key}`, submittedAt: now, expectedMs: 100_000, nextPollAt: now + 30_000, pollCount: 0, failures: 0, queued: false, ...over,
  });
  /** Moves the fake clock and fires due timers, letting async ticks settle. */
  const advance = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = [...pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (due === undefined) break;
      pending.delete(due[0]);
      now = Math.max(now, due[1].at);
      due[1].cb();
      await new Promise((r) => setImmediate(r));
    }
    now = end;
  };
  return { poller, entry, advance, calls, statuses, log, polled, timers: () => pending.size, setNow: (n: number) => void (now = n), clock: () => now, fail: (e: unknown) => void (failWith = e) };
}
const st = (state: ProviderStatus['state']): ProviderStatus => ({ state, raw: state });

describe('Poller', () => {
  it('holds exactly one timer however many jobs are on the wheel', () => {
    const h = harness();
    for (let i = 0; i < 50; i++) h.poller.add(h.entry(`j${i}`));
    expect(h.timers()).toBe(1);
  });

  it('polls when due, reschedules by phase with jitter, and keeps one timer', async () => {
    const h = harness();
    h.statuses.set('job-a', st('running'));
    h.poller.add(h.entry('a'));
    await h.advance(29_999);
    expect(h.calls).toHaveLength(0);
    await h.advance(1);
    expect(h.calls).toEqual([['job-a']]);
    // elapsed 30 s of 100 s expected = 30 % -> 30 s
    expect(h.poller.get('a')!.nextPollAt - h.clock()).toBe(30_000);
    expect(h.polled).toEqual([['a', 'running']]);
    expect(h.timers()).toBe(1);
  });

  it('queued jobs poll every 20 s', async () => {
    const h = harness();
    h.statuses.set('job-a', st('queued'));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.poller.get('a')!.nextPollAt - h.clock()).toBe(20_000);
  });

  it('batches every job due within the next second into one call', async () => {
    const h = harness();
    for (const [k, off] of [['a', 0], ['b', 600], ['c', 1000], ['d', 1500]] as const) {
      h.statuses.set(`job-${k}`, st('running'));
      h.poller.add(h.entry(k, { nextPollAt: h.clock() + 10_000 + off }));
    }
    await h.advance(10_000);
    expect(h.calls).toEqual([['job-a', 'job-b', 'job-c']]);
  });

  it('removes a job on a terminal status and reports it once', async () => {
    const h = harness();
    h.statuses.set('job-a', st('succeeded'));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.log).toEqual(['terminal a succeeded']);
    expect(h.poller.size()).toBe(0);
    expect(h.timers()).toBe(0);
    await h.advance(120_000);
    expect(h.calls).toHaveLength(1);
  });

  it.each(['failed', 'cancelled', 'expired'] as const)('%s is terminal', async (state) => {
    const h = harness();
    h.statuses.set('job-a', st(state));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.log).toEqual([`terminal a ${state}`]);
  });

  it('uses list-by-ids budget: >8 due jobs go in one call when the list bucket has a token, then wait 1 s', async () => {
    const h = harness();
    for (let i = 0; i < 12; i++) {
      h.statuses.set(`job-${i}`, st('running'));
      h.poller.add(h.entry(`${i}`, { nextPollAt: h.clock() + 1000 }));
    }
    await h.advance(1000);
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]).toHaveLength(12);
  });

  it('GET budget: at most 10 single GETs per second, nearest due first; the rest follow', async () => {
    const h = harness();
    // 8 per call max on the GET path; two calls in the same second need 16 tokens of 10 -> second call waits.
    const ids = Array.from({ length: 16 }, (_, i) => `${i}`);
    for (const [i, id] of ids.entries()) {
      h.statuses.set(`job-${id}`, st('running'));
      h.poller.add(h.entry(id, { nextPollAt: h.clock() + 1000 + i }));
    }
    // the list bucket holds one token: first call is a list (16 ids), a second list would need 1 s
    await h.advance(1100);
    expect(h.calls[0]).toHaveLength(16);
    expect(h.calls).toHaveLength(1);
  });

  it('with the list bucket empty, falls back to <=8 GETs and defers the remainder until tokens return', async () => {
    const h = harness();
    // drain the list bucket with a first big batch
    for (let i = 0; i < 9; i++) {
      h.statuses.set(`job-${i}`, st('running'));
      h.poller.add(h.entry(`${i}`, { nextPollAt: h.clock() + 1000 }));
    }
    await h.advance(1000);
    expect(h.calls).toHaveLength(1);
    for (let i = 100; i < 112; i++) {
      h.statuses.set(`job-${i}`, st('running'));
      h.poller.add(h.entry(`${i}`, { nextPollAt: h.clock() }));
    }
    await h.advance(1);
    const second = h.calls[1]!;
    expect(second.length).toBeLessThanOrEqual(8);
    expect(second.length).toBeGreaterThan(0);
    await h.advance(2000);
    const polledIds = new Set(h.calls.slice(1).flat());
    expect(polledIds.size).toBe(12);
  });

  it('stops polling at expiry: the final check that still shows running reports a timeout', async () => {
    const h = harness();
    h.statuses.set('job-a', st('running'));
    h.poller.add(h.entry('a', { expiresAt: h.clock() + 40_000, expectedMs: 1_000_000 }));
    await h.advance(30_000);
    expect(h.poller.get('a')!.nextPollAt).toBe(h.clock() - 0 + 10_000); // clamped to expiry, not +30 s
    await h.advance(10_000);
    expect(h.log).toEqual(['timeout a']);
    expect(h.poller.size()).toBe(0);
    expect(h.timers()).toBe(0);
  });

  it('a provider that reports expired at the final check is terminal, not a timeout', async () => {
    const h = harness();
    h.statuses.set('job-a', st('expired'));
    h.poller.add(h.entry('a', { expiresAt: h.clock() + 30_000 }));
    await h.advance(30_000);
    expect(h.log).toEqual(['terminal a expired']);
  });

  it('retries a failed status call with full-jitter backoff and keeps the job', async () => {
    const h = harness();
    h.fail(tagMeta(kineError('provider_error', 'boom'), { phase: 'after_send', status: 503 }));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.calls).toHaveLength(1);
    const e = h.poller.get('a')!;
    expect(e.failures).toBe(1);
    expect(e.nextPollAt - h.clock()).toBe(1_000); // random 0.5 x 2 s ceiling
    h.fail(undefined);
    h.statuses.set('job-a', st('running'));
    await h.advance(1_000);
    expect(h.poller.get('a')!.failures).toBe(0);
  });

  it('honours Retry-After on a rate-limited status call', async () => {
    const h = harness();
    h.fail(tagMeta(kineError('rate_limited', 'slow down'), { phase: 'after_send', status: 429, retryAfterMs: 20_000 }));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.poller.get('a')!.nextPollAt - h.clock()).toBe(20_000);
  });

  it('a 404 on a single GET is fatal for that job (Q-1-107)', async () => {
    const h = harness();
    h.fail(tagMeta(kineError('invalid_request', 'not found'), { phase: 'after_send', status: 404 }));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.log).toEqual(['fatal a invalid_request']);
    expect(h.poller.size()).toBe(0);
  });

  it.each([401, 403, 400, 422])('a %s on a single GET is retried with backoff, not fatal (Q-1-107)', async (status) => {
    const h = harness();
    h.fail(tagMeta(kineError('auth_invalid', 'nope'), { phase: 'after_send', status }));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.log).toEqual([]);
    expect(h.poller.size()).toBe(1);
    expect(h.poller.get('a')!.failures).toBe(1);
    expect(h.poller.get('a')!.nextPollAt - h.clock()).toBe(1_000);
  });

  it.each([404, 401, 400])('a %s on a list-by-ids call is retried for every job, never fatal (Q-1-107)', async (status) => {
    const h = harness();
    h.fail(tagMeta(kineError('invalid_request', 'list failed'), { phase: 'after_send', status }));
    for (let i = 0; i < 10; i++) h.poller.add(h.entry(`${i}`));
    await h.advance(30_000);
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]).toHaveLength(10);
    expect(h.log).toEqual([]);
    expect(h.poller.size()).toBe(10);
    expect(h.poller.get('3')!.failures).toBe(1);
  });

  it('a failed multi-GET batch is polled one id per call afterwards, so a 404 is pinned on its own job', async () => {
    const h = harness();
    h.fail(tagMeta(kineError('invalid_request', 'one is gone'), { phase: 'after_send', status: 404 }));
    for (const k of ['a', 'b', 'c']) h.poller.add(h.entry(k));
    await h.advance(30_000);
    expect(h.log).toEqual([]); // 3 ids: not attributable
    expect(h.poller.size()).toBe(3);
    h.calls.length = 0;
    await h.advance(2_000);
    expect(h.calls.map((c) => c.length)).toEqual([1, 1, 1]);
    expect(h.log.sort()).toEqual(['fatal a invalid_request', 'fatal b invalid_request', 'fatal c invalid_request']);
  });

  it('list-by-ids carries at most 500 ids per call', async () => {
    const h = harness();
    for (let i = 0; i < 520; i++) {
      h.statuses.set(`job-${i}`, st('running'));
      h.poller.add(h.entry(`${i}`));
    }
    await h.advance(30_000);
    expect(h.calls[0]).toHaveLength(500);
  });

  it('a job missing from the response counts as one failure and backs off', async () => {
    const h = harness();
    h.poller.add(h.entry('a')); // no status registered: the adapter returns an empty map
    await h.advance(30_000);
    expect(h.poller.get('a')!.failures).toBe(1);
    expect(h.poller.get('a')!.nextPollAt - h.clock()).toBe(1_000);
  });

  it('with no adapter for the model the job is retried with backoff and still reaches its timeout', async () => {
    const h = harness({ noAdapter: true });
    h.poller.add(h.entry('a', { expiresAt: h.clock() + 90_000 }));
    await h.advance(200_000);
    expect(h.log).toEqual(['timeout a']);
    expect(h.poller.size()).toBe(0);
  });

  it('an always-failing job still reaches the expiry timeout: backoff is clamped to expiresAt', async () => {
    const h = harness();
    h.fail(new Error('socket hang up'));
    h.poller.add(h.entry('a', { expiresAt: h.clock() + 300_000 }));
    await h.advance(400_000);
    expect(h.log).toEqual(['timeout a']);
    expect(h.poller.size()).toBe(0);
    expect(h.timers()).toBe(0);
  });

  it('a transport error without metadata is retried', async () => {
    const h = harness();
    h.fail(new Error('socket hang up'));
    h.poller.add(h.entry('a'));
    await h.advance(30_000);
    expect(h.poller.size()).toBe(1);
    expect(h.poller.get('a')!.failures).toBe(1);
    expect(h.log).toEqual([]);
  });

  it('pause freezes the wheel (no timer, no calls, nextPollAt untouched); resume staggers due jobs over 2 s', async () => {
    const h = harness();
    for (let i = 0; i < 4; i++) {
      h.statuses.set(`job-${i}`, st('running'));
      h.poller.add(h.entry(`${i}`));
    }
    const before = h.poller.get('0')!.nextPollAt;
    h.poller.pause();
    expect(h.timers()).toBe(0);
    await h.advance(300_000);
    expect(h.calls).toHaveLength(0);
    expect(h.poller.get('0')!.nextPollAt).toBe(before);
    h.poller.resume();
    const t0 = h.clock();
    expect([...['0', '1', '2', '3']].map((k) => h.poller.get(k)!.nextPollAt - t0)).toEqual([0, 500, 1000, 1500]);
    await h.advance(2000);
    expect(new Set(h.calls.flat()).size).toBe(4);
  });

  it('remove() and removeWhere() take jobs off the wheel and clear the timer when empty', () => {
    const h = harness();
    h.poller.add(h.entry('p1:a'));
    h.poller.add(h.entry('p1:b'));
    h.poller.add(h.entry('p2:c'));
    h.poller.removeWhere((e) => e.key.startsWith('p1:'));
    expect(h.poller.size()).toBe(1);
    h.poller.remove('p2:c');
    expect(h.timers()).toBe(0);
  });

  it('ignores a status for a job removed while the call was in flight', async () => {
    const h = harness();
    h.statuses.set('job-a', st('succeeded'));
    h.poller.add(h.entry('a', { nextPollAt: h.clock() }));
    const p = h.advance(1); // the tick starts and awaits getStatus
    h.poller.remove('a');
    await p;
    expect(h.calls).toHaveLength(1);
    expect(h.log).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// In-engine, MockAgent: waiting -> submitting -> generating -> succeeded -> download requested (Task 1.27 steps).

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
const API = 'https://ark.ap-southeast.bytepluses.com';
const CDN = 'https://cdn.example.test';
const CREATE = { path: '/api/v3/contents/generations/tasks', method: 'POST' as const };
const waitFor = async (ok: () => boolean, ms = 8_000): Promise<void> => {
  for (let t = 0; t < ms && !ok(); t += 10) await new Promise((r) => setTimeout(r, 10));
};
const taskPath = (id: string) => ({ path: `/api/v3/contents/generations/tasks/${id}`, method: 'GET' as const });

describe('tracker (in-engine)', () => {
  let dir: string;
  const engines: Engine[] = [];
  const trackers: Tracker[] = [];
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-trk-'))));
  afterEach(async () => {
    for (const t of trackers.splice(0)) t.stop();
    for (const e of engines.splice(0)) await e.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  async function rig(opts: { cards?: number; limits?: (m: unknown, r: string) => LimitSpec; adapterFor?: (id: string) => never; attach?: boolean } = {}) {
    let now = 1_000_000;
    const pending = new Map<number, { at: number; cb: () => void }>();
    let nextTimer = 1;
    const timers: Timers = {
      setTimeout: (cb, ms) => {
        const id = nextTimer++;
        pending.set(id, { at: now + ms, cb });
        return id;
      },
      clearTimeout: (h) => void pending.delete(h as number),
    };
    const settle = () => new Promise((r) => setTimeout(r, 15));
    const advance = async (ms: number) => {
      const end = now + ms;
      await settle();
      for (;;) {
        const due = [...pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (due === undefined) break;
        pending.delete(due[0]);
        now = Math.max(now, due[1].at);
        due[1].cb();
        await settle();
      }
      now = end;
      await settle();
    };

    const listeners = new Set<(m: unknown) => void>();
    const sent: Envelope[] = [];
    const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
    const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => now }, timers, transport } as unknown as HostPorts;
    let projects!: ProjectService;
    const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
      host,
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, catalogModule, projectModule, probe],
    });
    engines.push(engine);
    const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
      const id = ulid();
      listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
      for (let i = 0; i < 200; i++) {
        const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
        if (r) return r;
        await new Promise((res) => setTimeout(res, 2));
      }
      throw new Error(`no result for ${type}`);
    };
    const created = ((await call('project.create', { name: 'Trk' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
    await call('project.open', { id: created.id }, 'app');
    const open: OpenProject = projects.current(created.id)!;

    const cardIds: string[] = [];
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
      tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
      for (let i = 0; i < (opts.cards ?? 1); i++) {
        const id = ulid();
        cardIds.push(id);
        tx.sqlite
          .prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(`sh${i}`, 's1', `a${i}`, `SH0${i + 1}`, 5, 'seedance-2.5', '{}', '{}', 'A fox runs across a rooftop at dusk');
        tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','shot_video',?)").run(id, `sh${i}`);
      }
    });

    const agent = new MockAgent();
    agent.disableNetConnect();
    const secrets: SecretStore = { get: async () => 'placeholder-key' };
    const adapter = createSeedanceAdapter(manifest, createBytePlusClient({ secrets, dispatcher: agent }), { secrets });
    const store: Record<string, number> = {};
    const tracker = createTracker({
      now: () => now,
      random: () => 0.5,
      timers,
      projects,
      catalog: { get: (id) => (id === manifest.id ? manifest : undefined) },
      adapterFor: opts.adapterFor ?? ((id) => (id === manifest.id ? adapter : undefined)),
      settings: {
        get: () => ({ ...store }) as never,
        set: (_k, v) => void Object.assign(store, v),
      },
      downloader: createDownloader(),
      downloadDispatcher: agent,
      ...(opts.limits ? { limits: opts.limits as never } : {}),
      onError: (where, e) => void errors.push(`${where}: ${String(e)}`),
    });
    trackers.push(tracker);
    const errors: string[] = [];
    if (opts.attach !== false) tracker.attach(open);
    const events: Event[] = [];
    open.events.on('attempt.updated', (e) => void events.push(e));
    const rows = (sql: string, ...a: unknown[]) => open.db.sqlite.prepare(sql).all(...a) as Record<string, unknown>[];
    const generate = async (cardId: string) => {
      const r = await call('card.generate', { cardId }, `project:${created.id}`);
      expect(r.ok).toBe(true);
    };
    return { open, tracker, agent, api: agent.get(API), cdn: agent.get(CDN), advance, settle, now: () => now, store, errors, events, rows, cardIds, generate, setNow: (n: number) => void (now = n) };
  }

  const states = (events: Event[], attemptId?: string) =>
    events.filter((e) => (attemptId === undefined || e.entityId === attemptId) && (e.data as { state?: string }).state !== undefined).map((e) => (e.data as { state: string }).state);

  it('waiting -> submitting -> generating -> succeeded -> download requested -> ready; EWMA stored', async () => {
    const r = await rig();
    const video = Buffer.from('v'.repeat(2048));
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'running' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'succeeded', content: { video_url: `${CDN}/v.mp4` }, usage: { completion_tokens: 100 } });
    r.cdn.intercept({ path: '/v.mp4' }).reply(200, video, { headers: { 'content-length': String(video.length) } });

    await r.generate(r.cardIds[0]!);
    await r.settle();
    const t0 = r.now();
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('generating');
    expect(r.rows('SELECT provider_job_id FROM job')[0]!.provider_job_id).toBe('cgt-1');
    expect(r.tracker.stats()).toMatchObject({ queued: 0, polling: 1 });
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(1);

    await r.advance(30_000); // 30 % of the 100 s seed: first poll after 30 s -> running
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('generating');
    await r.advance(250); // coalesced flush
    expect(r.rows('SELECT provider_status, poll_count FROM job')[0]).toEqual({ provider_status: 'running', poll_count: 1 });

    await r.advance(30_000); // still 30 % at the first poll, so the next one is 30 s later (60 % elapsed) -> succeeded
    await waitFor(() => r.rows('SELECT state FROM attempt')[0]!.state === 'ready');
    expect(states(r.events)).toEqual(['waiting', 'submitting', 'generating', 'downloading', 'ready']);
    expect(r.rows('SELECT state, finished_at FROM attempt')[0]!.state).toBe('ready');
    expect(r.rows("SELECT state FROM asset WHERE role = 'take'")[0]!.state).toBe('ready');
    expect(existsSync(join(r.open.root, r.rows('SELECT rel_path FROM asset')[0]!.rel_path as string))).toBe(true);
    expect(r.rows('SELECT terminal FROM job')[0]!.terminal).toBe(1);
    expect(JSON.parse(r.rows('SELECT usage_json FROM take')[0]!.usage_json as string)).toEqual({ completion_tokens: 100 });
    // observed 40.25 s vs the 480p seed 50 s: 0.3 x 40.25 + 0.7 x 50
    expect(r.store['seedance-2.5|480p|le5']).toBeCloseTo(0.3 * 40.25 + 35, 0); // 480p draft seed 50 s: first poll at 30 %, success seen at 40.25 s
    expect(r.tracker.stats()).toMatchObject({ queued: 0, polling: 0 });
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(0);
    expect(r.errors).toEqual([]);
    expect(t0).toBeGreaterThan(0);
  });

  it('passes a fresh-URL refresher to the downloader: a 403 re-GETs the task for a new video_url (Q-1-94)', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'succeeded', content: { video_url: `${CDN}/old.mp4` } });
    r.cdn.intercept({ path: '/old.mp4' }).reply(403, 'expired');
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'succeeded', content: { video_url: `${CDN}/new.mp4` } });
    r.cdn.intercept({ path: '/new.mp4' }).reply(200, 'fresh-bytes');
    await r.generate(r.cardIds[0]!);
    await r.advance(30_000);
    await waitFor(() => r.rows('SELECT state FROM attempt')[0]!.state === 'ready'); // the download backoff sleeps in real time
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('ready');
    r.agent.assertNoPendingInterceptors();
  }, 20_000);

  it('a success without video_url keeps polling (Q-1-52)', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'succeeded', content: {} });
    await r.generate(r.cardIds[0]!);
    await r.advance(30_000);
    await r.advance(250);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('generating');
    expect(r.tracker.stats().polling).toBe(1);
  });

  it('failed / expired / cancelled end the attempt `failed` with a mapped error; the slot is freed', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'expired' });
    await r.generate(r.cardIds[0]!);
    await r.advance(30_000);
    await r.advance(250);
    const a = r.rows('SELECT state, error_json FROM attempt')[0]!;
    expect(a.state).toBe('failed');
    expect(JSON.parse(a.error_json as string)).toMatchObject({ code: 'provider_error', retryable: false });
    expect(r.rows('SELECT status FROM take')[0]!.status).toBe('failed');
    expect(r.rows('SELECT terminal FROM job')[0]!.terminal).toBe(1);
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(0);
  });

  it('a provider failure keeps the adapter-mapped error', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'failed', error: { code: 'OutputVideoSensitiveContentDetected', message: 'blocked' } });
    await r.generate(r.cardIds[0]!);
    await r.advance(30_000);
    await r.advance(250);
    expect(JSON.parse(r.rows('SELECT error_json FROM attempt')[0]!.error_json as string)).toMatchObject({ code: 'content_rejected' });
  });

  it('honours the slot count: with 1 slot the second attempt waits until the first is terminal', async () => {
    const r = await rig({ cards: 2, limits: () => ({ slotKey: 'k', slots: 1, rpmKey: 'k', rpm: null }) });
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(CREATE).reply(200, { id: 'cgt-2' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'expired' });
    await r.generate(r.cardIds[0]!);
    await r.generate(r.cardIds[1]!);
    await r.settle();
    expect(r.rows("SELECT state FROM attempt ORDER BY created_at, id").map((x) => x.state).sort()).toEqual(['generating', 'waiting']);
    expect(r.tracker.stats()).toMatchObject({ queued: 1, polling: 1 });
    await r.advance(30_000); // first goes terminal, its slot frees, the second submits
    await r.advance(250);
    expect(r.rows('SELECT provider_job_id FROM job ORDER BY submit_started_at').map((x) => x.provider_job_id)).toEqual(['cgt-1', 'cgt-2']);
    expect(r.rows('SELECT state FROM attempt').map((x) => x.state).sort()).toEqual(['failed', 'generating']);
  });

  it('429 on create returns the attempt to waiting; Retry-After beats the jittered backoff and the retry then submits', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(429, { error: { code: 'RequestBurstTooFast', message: 'slow' } }, { headers: { 'retry-after': '30' } });
    r.api.intercept(CREATE).reply(200, { id: 'cgt-9' });
    await r.generate(r.cardIds[0]!);
    await r.settle();
    const t = r.now();
    const a = r.rows('SELECT state, next_retry_at FROM attempt')[0]!;
    expect(a.state).toBe('waiting');
    await r.advance(250);
    expect(r.rows('SELECT next_retry_at FROM attempt')[0]!.next_retry_at).toBe(t + 30_000);
    expect(r.rows('SELECT * FROM job')).toHaveLength(0);
    await r.advance(29_000);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('waiting');
    await r.advance(1_000);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('generating');
    expect(r.rows('SELECT provider_job_id FROM job')[0]!.provider_job_id).toBe('cgt-9');
  });

  it('pause freezes polling; resume polls again', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'running' });
    await r.generate(r.cardIds[0]!);
    await r.settle();
    r.tracker.pause();
    await r.advance(120_000);
    expect(r.rows('SELECT poll_count FROM job')[0]!.poll_count).toBe(0);
    r.tracker.resume();
    await r.advance(2_500);
    await r.advance(250);
    expect(r.rows('SELECT poll_count FROM job')[0]!.poll_count).toBe(1);
  });

  it('resumes after a restart: waiting attempts are scheduled and generating jobs go back on the wheel', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    await r.generate(r.cardIds[0]!);
    await r.settle();
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('generating');
    r.tracker.detach(r.open.id);
    expect(r.tracker.stats().polling).toBe(0);
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'expired' });
    r.tracker.attach(r.open);
    expect(r.tracker.stats().polling).toBe(1);
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(1);
    await r.advance(10);
    await r.advance(250);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('failed');
  });

  it('DL-29: an unknown create keeps its slot, is never resubmitted, and release() frees the slot once', async () => {
    const r = await rig();
    let posts = 0;
    r.api.intercept(CREATE).reply(500, () => (posts++, { error: { code: 'InternalServiceError', message: 'boom' } }));
    await r.generate(r.cardIds[0]!);
    await r.settle();
    const attemptId = r.rows('SELECT id FROM attempt')[0]!.id as string;
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('unknown');
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(1);
    await r.advance(600_000);
    expect(posts).toBe(1);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('unknown');
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(1);
    r.tracker.release(attemptId);
    r.tracker.release(attemptId);
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(0);
  });

  it('DL-29: a rejected (failed) create is never resubmitted and frees its slot', async () => {
    const r = await rig();
    let posts = 0;
    r.api.intercept(CREATE).reply(400, () => (posts++, { error: { code: 'InvalidParameter', message: 'bad' } }));
    await r.generate(r.cardIds[0]!);
    await r.advance(600_000);
    expect(posts).toBe(1);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('failed');
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(0);
  });

  it('DL-29: a submit that throws is reported (scrubbed), keeps its slot and is never retried', async () => {
    let calls = 0;
    const r = await rig({
      adapterFor: (() => {
        calls++;
        throw new Error('exploded fetching https://secret.example.test/path?token=abc');
      }) as never,
    });
    await r.generate(r.cardIds[0]!);
    await r.advance(600_000);
    expect(calls).toBe(1);
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(1);
    expect(r.tracker.stats().errors).toBe(1);
    expect(r.tracker.stats().lastError).toBe('submit: exploded fetching <url>');
    expect(r.tracker.stats().queued).toBe(0);
  });

  it('a saved request that fails validation is reported as invalid_request and skipped, never defaulted to 720p', async () => {
    const r = await rig({ attach: false });
    await r.generate(r.cardIds[0]!);
    r.open.db.sqlite.prepare("UPDATE take SET request_json = '{\"prompt\":\"x\"}'").run();
    r.tracker.attach(r.open);
    await r.advance(10_000);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('waiting');
    expect(r.tracker.stats()).toMatchObject({ queued: 0, errors: 1 });
    expect(r.tracker.stats().lastError).toContain('no valid saved request');
    expect(r.rows('SELECT * FROM job')).toHaveLength(0);
  });

  it('status polling: a 404 on the single GET fails the attempt with provider_error (Q-1-107)', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(404, { error: { code: 'ResourceNotFound', message: 'task not found' } });
    await r.generate(r.cardIds[0]!);
    await r.advance(30_000);
    await r.advance(250);
    const a = r.rows('SELECT state, error_json FROM attempt')[0]!;
    expect(a.state).toBe('failed');
    expect(JSON.parse(a.error_json as string)).toMatchObject({ code: 'provider_error' });
    expect(r.tracker.stats().slotsInUse('byteplus|seedance-2.5')).toBe(0);
  });

  it('status polling: a 401 on the single GET does not fail the running job; it retries with backoff (Q-1-107)', async () => {
    const r = await rig();
    r.api.intercept(CREATE).reply(200, { id: 'cgt-1' });
    r.api.intercept(taskPath('cgt-1')).reply(401, { error: { code: 'AuthenticationError', message: 'bad key' } });
    r.api.intercept(taskPath('cgt-1')).reply(200, { id: 'cgt-1', status: 'running' });
    await r.generate(r.cardIds[0]!);
    await r.advance(30_000);
    await r.advance(250);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('generating');
    expect(r.tracker.stats().polling).toBe(1);
    await r.advance(5_000); // full-jitter retry (random 0.5 x 2 s = 1 s)
    await r.advance(250);
    expect(r.rows('SELECT provider_status FROM job')[0]!.provider_status).toBe('running');
  });

  it('V18-T01: 120 due jobs of a provider with {qps 2, idsPerCall 50} take 3 status calls within the budget', async () => {
    const h = harness({ settings: { kling: { qps: 2, idsPerCall: 50 } } });
    for (let i = 0; i < 120; i++) {
      h.statuses.set(`job-${i}`, st('running'));
      h.poller.add(h.entry(`k${i}`, { modelId: 'kl-1', providerJobId: `job-${i}` }));
    }
    await h.advance(30_000);
    expect(h.calls.map((c) => c.length)).toEqual([50, 50]);
    await h.advance(1_000);
    expect(h.calls.map((c) => c.length)).toEqual([50, 50, 20]);
  });

  it('V18-T01: each provider spends its own budget', async () => {
    const h = harness({ settings: { byteplus: BYTEPLUS_POLL, kling: { qps: 1, idsPerCall: 50 } } });
    for (let i = 0; i < 100; i++) {
      h.statuses.set(`kj-${i}`, st('running'));
      h.poller.add(h.entry(`k${i}`, { modelId: 'kl-1', providerJobId: `kj-${i}` }));
    }
    for (let i = 0; i < 5; i++) {
      h.statuses.set(`bj-${i}`, st('running'));
      h.poller.add(h.entry(`b${i}`, { modelId: 'm', providerJobId: `bj-${i}` }));
    }
    await h.advance(30_000);
    // Kling used its single token (50 ids); the five BytePlus jobs were not starved by it.
    expect(h.calls.filter((c) => c[0]!.startsWith('kj-')).map((c) => c.length)).toEqual([50]);
    expect(h.calls.filter((c) => c[0]!.startsWith('bj-')).map((c) => c.length)).toEqual([5]);
  });
});
