// Recovery on project open (04 §3 table, 07 §11, Q-1-105) and the poll-time auto-retry (07 §7).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope, type Event } from '@kine/schema';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { transitionAttempt, type AttemptState } from '../domain/attempt';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import type { ModelAdapter, ProviderStatus } from '../providers/types';
import { createRecoverDiagnostics, maybeAutoRetry, onAttemptUpdated, recoverProject, recoveryAction, type RecoverContext } from './recover';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-rec-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const ALL_STATES: AttemptState[] = ['waiting', 'submitting', 'generating', 'downloading', 'ready', 'failed', 'paused', 'unknown', 'cancelled', 'lost'];
const REL = 'scenes/S012_rooftop/SH03/takes/T01_std_720p_seedance-2-5.mp4';

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 9000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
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
  const created = ((await call('project.create', { name: 'Rec' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open: OpenProject = projects.current(created.id)!;
  open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}','A fox runs')").run();
    tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','sh1')").run();
  });
  let n = 0;
  /** A take with one attempt in `state`; `job` adds the job row (`providerJobId` null = the tx1/tx2 crash window). */
  const seed = (state: AttemptState, o: { job?: { providerJobId: string | null; terminal?: boolean; mode?: 'async' | 'sync' }; error?: object; count?: number; trigger?: string } = {}) => {
    const takeId = ulid();
    const attemptId = ulid();
    n++;
    const request = { prompt: 'A fox runs', modelId: 'seedance-2.5', provider: 'byteplus', durationSec: 5, settings: { resolution: '720p' }, relPath: REL.replace('T01', `T0${n}`) };
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'standard','seedance-2.5','byteplus',?,?,1)").run(takeId, n, JSON.stringify(request), state);
      tx.sqlite
        .prepare('INSERT INTO attempt (id,take_id,number,trigger,state,error_json,auto_retry_count,created_at,submitted_at) VALUES (?,?,1,?,?,?,?,1,?)')
        .run(attemptId, takeId, o.trigger ?? 'user', state, o.error ? JSON.stringify(o.error) : null, o.count ?? 0, o.job?.providerJobId ? 500 : null);
      if (o.job) {
        tx.sqlite
          .prepare('INSERT INTO job (id,attempt_id,provider,model_id,idem_key,mode,submit_started_at,provider_job_id,terminal) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(ulid(), attemptId, 'byteplus', 'seedance-2.5', ulid(), o.job.mode ?? 'async', 400, o.job.providerJobId, o.job.terminal ? 1 : 0);
      }
    });
    return { takeId, attemptId };
  };
  const rows = (sql: string, ...a: unknown[]) => open.db.sqlite.prepare(sql).all(...a) as Record<string, unknown>[];
  return { open, seed, rows };
}

function rig(statuses: Record<string, ProviderStatus | Error> = {}) {
  const tracker = { hold: vi.fn(() => true), release: vi.fn(), track: vi.fn(() => true) };
  const download = vi.fn(async (_ctx: unknown, input: { attemptId: string }) => ({ assetId: 'a', relPath: 'x', sha256: 'h', sizeBytes: 1, ...input }));
  const errors: string[] = [];
  const adapter = {
    getStatus: async (ids: string[]) => {
      const out = new Map<string, ProviderStatus>();
      for (const id of ids) {
        const s = statuses[id];
        if (s instanceof Error) throw s;
        if (s !== undefined) out.set(id, s);
      }
      return out;
    },
    extractResult: (s: ProviderStatus) => s.result!,
  } as unknown as ModelAdapter;
  const ctx = (open: OpenProject): RecoverContext => ({
    project: open,
    now: () => 9000,
    random: () => 0.5,
    adapterFor: (id) => (id === 'seedance-2.5' ? adapter : undefined),
    tracker,
    downloader: { download } as never,
    onError: (where, e) => void errors.push(`${where}: ${String(e)}`),
  });
  return { tracker, download, errors, ctx };
}

describe('recoveryAction (04 §3 table, total over states)', () => {
  it('maps every attempt state', () => {
    expect(Object.fromEntries(ALL_STATES.map((s) => [s, recoveryAction(s)]))).toEqual({
      waiting: 'tracker',
      paused: 'tracker',
      generating: 'tracker',
      submitting: 'mark_unknown',
      unknown: 'hold_slot',
      downloading: 'resume_download',
      ready: 'none',
      failed: 'none',
      cancelled: 'none',
      lost: 'none',
    });
  });
  it('agrees with the state machine: every state with a response_lost edge is marked unknown', () => {
    for (const s of ALL_STATES) {
      const lost = transitionAttempt(s, { type: 'response_lost' }) !== null;
      expect(lost).toBe(recoveryAction(s) === 'mark_unknown');
    }
  });
});

describe('recoverProject', () => {
  it('submitting without a provider job id becomes unknown (submit_unconfirmed) and keeps its slot', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('submitting', { job: { providerJobId: null } });
    const events: Event[] = [];
    b.open.events.on('attempt.updated', (e) => void events.push(e));
    const r = rig();
    await recoverProject(r.ctx(b.open));
    expect(b.rows('SELECT state, error_json FROM attempt WHERE id = ?', attemptId)[0]).toMatchObject({ state: 'unknown' });
    expect(JSON.parse(b.rows('SELECT error_json FROM attempt WHERE id = ?', attemptId)[0]!.error_json as string)).toMatchObject({ code: 'submit_unconfirmed', retryable: false });
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('unknown');
    expect(events.map((e) => (e.data as { state?: string }).state)).toEqual(['unknown']);
    expect(r.tracker.hold).toHaveBeenCalledWith(b.open.id, attemptId);
  });

  it('re-holds attempts that were already unknown, and leaves waiting / generating / ready / failed alone', async () => {
    const b = await boot();
    const u = b.seed('unknown');
    const others = (['waiting', 'generating', 'ready', 'failed', 'cancelled', 'lost', 'paused'] as const).map((s) => [s, b.seed(s, s === 'generating' ? { job: { providerJobId: 'cgt-g' } } : {})] as const);
    const r = rig();
    await recoverProject(r.ctx(b.open));
    expect(r.tracker.hold).toHaveBeenCalledTimes(1);
    expect(r.tracker.hold).toHaveBeenCalledWith(b.open.id, u.attemptId);
    for (const [s, ids] of others) expect(b.rows('SELECT state FROM attempt WHERE id = ?', ids.attemptId)[0]!.state).toBe(s);
    expect(r.download).not.toHaveBeenCalled();
  });

  it('downloading with a succeeded provider task restarts the download with a fresh URL', async () => {
    const b = await boot();
    const { attemptId } = b.seed('downloading', { job: { providerJobId: 'cgt-d', terminal: true } });
    const r = rig({ 'cgt-d': { state: 'succeeded', raw: 'succeeded', result: { outputs: [{ url: 'https://cdn.example/v.mp4', mime: 'video/mp4' }], urlExpiresAt: 123456 } } });
    await recoverProject(r.ctx(b.open));
    expect(r.download).toHaveBeenCalledTimes(1);
    const [, input] = r.download.mock.calls[0]! as unknown as [unknown, Record<string, unknown>];
    expect(input).toMatchObject({ attemptId, url: 'https://cdn.example/v.mp4', role: 'take', urlExpiresAt: 123456 });
    expect(String(input['relPath'])).toMatch(/^scenes\/S012_rooftop\/SH03\/takes\/T0\d_std_720p/);
  });

  it('downloading whose task the provider reports expired goes lost (result_expired)', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('downloading', { job: { providerJobId: 'cgt-e', terminal: true } });
    const r = rig({ 'cgt-e': { state: 'expired', raw: 'expired' } });
    await recoverProject(r.ctx(b.open));
    expect(r.download).not.toHaveBeenCalled();
    expect(b.rows('SELECT state, error_json FROM attempt WHERE id = ?', attemptId)[0]).toMatchObject({ state: 'lost' });
    expect(JSON.parse(b.rows('SELECT error_json FROM attempt WHERE id = ?', attemptId)[0]!.error_json as string).code).toBe('result_expired');
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('lost');
  });

  it('a sync downloading attempt (no provider job id, no status call) goes lost with result_expired', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('downloading', { job: { providerJobId: null, terminal: true, mode: 'sync' } });
    const r = rig();
    await recoverProject(r.ctx(b.open));
    expect(r.download).not.toHaveBeenCalled();
    expect(r.errors).toEqual([]);
    expect(b.rows('SELECT state FROM attempt WHERE id = ?', attemptId)[0]!.state).toBe('lost');
    expect(JSON.parse(b.rows('SELECT error_json FROM attempt WHERE id = ?', attemptId)[0]!.error_json as string).code).toBe('result_expired');
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('lost');
  });

  it('a sync submitting attempt goes unknown (no reconcile) and keeps its slot held', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('submitting', { job: { providerJobId: null, mode: 'sync' } });
    const r = rig();
    await recoverProject(r.ctx(b.open));
    expect(b.rows('SELECT state FROM attempt WHERE id = ?', attemptId)[0]!.state).toBe('unknown');
    expect(JSON.parse(b.rows('SELECT error_json FROM attempt WHERE id = ?', attemptId)[0]!.error_json as string)).toMatchObject({ code: 'submit_unconfirmed', message: expect.stringContaining('may have started this generation') });
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('unknown');
    expect(r.tracker.hold).toHaveBeenCalledWith(b.open.id, attemptId);
  });

  it('a failed status call leaves the attempt downloading and reports without throwing', async () => {
    const b = await boot();
    const { attemptId } = b.seed('downloading', { job: { providerJobId: 'cgt-x', terminal: true } });
    const r = rig({ 'cgt-x': new Error('offline') });
    await expect(recoverProject(r.ctx(b.open))).resolves.toBeUndefined();
    expect(b.rows('SELECT state FROM attempt WHERE id = ?', attemptId)[0]!.state).toBe('downloading');
    expect(r.errors.join()).toContain('recover.download');
  });
});

describe('maybeAutoRetry (07 §7, poll-time provider_error only)', () => {
  const err = (code: string, retryable = true) => ({ code, message: 'm', retryable, at: 1 });
  async function run(code: string, o: { retryable?: boolean; count?: number; job?: boolean } = {}) {
    const b = await boot();
    const { attemptId, takeId } = b.seed('failed', {
      error: err(code, o.retryable ?? true),
      count: o.count ?? 0,
      job: o.job === false ? { providerJobId: null } : { providerJobId: 'cgt-1', terminal: true },
    });
    const r = rig();
    const made = maybeAutoRetry(r.ctx(b.open), attemptId);
    return { b, takeId, made, attempts: b.rows('SELECT number, trigger, state, auto_retry_count, next_retry_at FROM attempt WHERE take_id = ? ORDER BY number', takeId) };
  }

  it('creates attempt n+1 (auto_retry, count+1, jittered next_retry_at) on the same take', async () => {
    const { attempts, b, takeId, made } = await run('provider_error');
    expect(made).toBeDefined();
    expect(attempts).toEqual([
      expect.objectContaining({ number: 1, state: 'failed' }),
      { number: 2, trigger: 'auto_retry', state: 'waiting', auto_retry_count: 1, next_retry_at: 9000 + 1000 }, // random 0.5 x 2 s
    ]);
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('waiting');
  });

  it('retries provider_overloaded too, and stops after the third auto retry', async () => {
    expect((await run('provider_overloaded')).attempts).toHaveLength(2);
    expect((await run('provider_error', { count: 2 })).attempts).toHaveLength(2);
    expect((await run('provider_error', { count: 3 })).attempts).toHaveLength(1);
  });

  it.each(['content_rejected', 'invalid_request', 'auth_invalid', 'timeout', 'quota_exhausted', 'submit_unconfirmed'])('never retries %s', async (code) => {
    expect((await run(code)).attempts).toHaveLength(1);
  });

  it('never retries a non-retryable provider_error (expired / not found) or a submit-time failure', async () => {
    expect((await run('provider_error', { retryable: false })).attempts).toHaveLength(1);
    expect((await run('provider_error', { job: false })).attempts).toHaveLength(1);
  });

  it('is idempotent: a newer attempt already exists', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('failed', { error: err('provider_error'), job: { providerJobId: 'cgt-1', terminal: true } });
    const r = rig();
    maybeAutoRetry(r.ctx(b.open), attemptId);
    maybeAutoRetry(r.ctx(b.open), attemptId);
    expect(b.rows('SELECT number FROM attempt WHERE take_id = ?', takeId)).toHaveLength(2);
  });
});

describe('stored JSON is parsed, not trusted', () => {
  it('error_json that is not a KineError (or not JSON) is never auto-retried and is reported', async () => {
    const b = await boot();
    const r = rig();
    for (const bad of [{ code: 'provider_error' }, { code: 'nonsense', message: 'm', retryable: true, at: 1 }, 'not json{']) {
      const { attemptId, takeId } = b.seed('failed', { job: { providerJobId: 'cgt-1', terminal: true } });
      b.open.tx((tx) => tx.sqlite.prepare('UPDATE attempt SET error_json = ? WHERE id = ?').run(typeof bad === 'string' ? bad : JSON.stringify(bad), attemptId));
      expect(maybeAutoRetry(r.ctx(b.open), attemptId)).toBeUndefined();
      expect(b.rows('SELECT number FROM attempt WHERE take_id = ?', takeId)).toHaveLength(1);
    }
    expect(r.errors).toHaveLength(3);
    expect(r.errors[0]).toContain('recover.autoRetry');
  });

  it('request_json without a valid relPath: the download is skipped and reported', async () => {
    const b = await boot();
    const r = rig({ 'cgt-d': { state: 'succeeded', raw: 'succeeded', result: { outputs: [{ url: 'https://cdn.example/v.mp4', mime: 'video/mp4' }] } } });
    for (const bad of ['{}', '{"relPath":42}', 'nope']) {
      const { takeId } = b.seed('downloading', { job: { providerJobId: 'cgt-d', terminal: true } });
      b.open.tx((tx) => tx.sqlite.prepare('UPDATE take SET request_json = ? WHERE id = ?').run(bad, takeId));
    }
    await recoverProject(r.ctx(b.open));
    expect(r.download).not.toHaveBeenCalled();
    expect(r.errors).toHaveLength(3);
    expect(r.errors[0]).toContain('recover.download');
  });
});

describe('recover diagnostics (PL-23)', () => {
  it('counts reports, keeps the last one and strips URLs', () => {
    const d = createRecoverDiagnostics();
    expect(d.stats()).toEqual({ errors: 0, lastError: undefined });
    d.onError('recover.download', new Error('GET https://cdn.example/v.mp4?sig=secret failed'));
    d.onError('recover.scan', 'http://127.0.0.1:1/x broke');
    const s = d.stats();
    expect(s.errors).toBe(2);
    expect(s.lastError).toBe('recover.scan: <url> broke');
    expect(JSON.stringify(s)).not.toContain('secret');
  });

  it('a throwing forward hook never breaks reporting', () => {
    const d = createRecoverDiagnostics(() => {
      throw new Error('hook');
    });
    expect(() => d.onError('x', 'y')).not.toThrow();
    expect(d.stats().errors).toBe(1);
  });

  it('recovery and the auto-retry listener report into it instead of swallowing', async () => {
    const b = await boot();
    const d = createRecoverDiagnostics();
    const r = rig({ 'cgt-x': new Error('offline at https://api.example/t/1') });
    const ctx = { ...r.ctx(b.open), onError: d.onError };
    b.seed('downloading', { job: { providerJobId: 'cgt-x', terminal: true } });
    await recoverProject(ctx);
    expect(d.stats().errors).toBe(1);
    expect(d.stats().lastError).toBe('recover.download: offline at <url>');

    const broken = { ...ctx, project: { ...b.open, db: { sqlite: { prepare: () => { throw new Error('db gone'); } } } } } as unknown as RecoverContext;
    onAttemptUpdated(broken, { entityId: 'x', data: { state: 'failed' } });
    expect(d.stats()).toEqual({ errors: 2, lastError: 'recover.autoRetry: db gone' });
    onAttemptUpdated(broken, { entityId: 'x', data: { state: 'ready' } }); // not failed: ignored
    expect(d.stats().errors).toBe(2);
  });
});
