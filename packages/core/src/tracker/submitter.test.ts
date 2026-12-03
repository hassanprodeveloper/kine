// submitAttempt (Task 1.26): job saved with idem_key before HTTP, DL-29 create classification, never auto-retried.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { errors, MockAgent } from 'undici';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope, type Event } from '@kine/schema';
import { fakeCredentials } from '../../test/fake-credentials';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import { KineErrorException } from '../errors';
import type { HostPorts, SecretStore, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import { createBytePlusClient } from '../providers/byteplus/client';
import { manifest } from '../providers/byteplus/models/seedance-2-5';
import { manifest as seedream } from '../providers/byteplus/models/seedream-5-5';
import { createSeedanceAdapter } from '../providers/byteplus/seedance';
import { createSeedreamAdapter } from '../providers/byteplus/seedream';
import type { ModelAdapter } from '../providers/types';
import { submitAttempt, type SubmitContext } from './submitter';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
const NOW = 7000;
const CREATE = { path: '/api/v3/contents/generations/tasks', method: 'POST' as const };
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sub-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  open: OpenProject;
  attemptId: string;
  takeId: string;
  pool: ReturnType<MockAgent['get']>;
  ctx: SubmitContext;
  events: Event[];
  rows(sql: string, ...a: unknown[]): Record<string, unknown>[];
}

async function boot(opts: { key?: string | null; settings?: object } = {}): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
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
  const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('project.create', { name: 'Sub' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const ids = { cardId: ulid(), shotId: ulid() };
  open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    tx.sqlite
      .prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(ids.shotId, 's1', 'a', 'SH03', 5, 'seedance-2.5', JSON.stringify(opts.settings ?? {}), '{}', 'A fox runs across a rooftop at dusk');
    tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','shot_video',?)").run(ids.cardId, ids.shotId);
  });
  const gen = (await call('card.generate', { cardId: ids.cardId }, `project:${created.id}`)) as Extract<Result, { ok: true }>;
  expect(gen.ok).toBe(true);
  const rows = (sql: string, ...a: unknown[]) => open.db.sqlite.prepare(sql).all(...a) as Record<string, unknown>[];
  const agent = new MockAgent();
  agent.disableNetConnect();
  const secrets: SecretStore = { get: async () => (opts.key === undefined ? 'placeholder-key' : opts.key) };
  const adapter = createSeedanceAdapter(manifest, createBytePlusClient({ secrets, dispatcher: agent }), { now: () => NOW, secrets });
  const events: Event[] = [];
  open.events.on('attempt.updated', (e) => void events.push(e));
  return {
    open,
    attemptId: rows('SELECT id FROM attempt')[0]!.id as string,
    takeId: rows('SELECT id FROM take')[0]!.id as string,
    pool: agent.get('https://ark.ap-southeast.bytepluses.com'),
    ctx: { project: open, adapterFor: (id) => (id === manifest.id ? adapter : undefined), now: () => NOW },
    events,
    rows,
  };
}

const ok200 = { id: 'cgt-placeholder-1' };

describe('submitAttempt', () => {
  it('saves the job (idem_key ULID, submit_started_at) with attempt submitting BEFORE the HTTP call; 2xx id -> generating', async () => {
    const r = await boot();
    let atRequest: { job: Record<string, unknown>[]; attempt: string; take: string; body: unknown } | undefined;
    r.pool.intercept(CREATE).reply(200, (o) => {
      atRequest = {
        job: r.rows('SELECT * FROM job'),
        attempt: r.rows('SELECT state FROM attempt')[0]!.state as string,
        take: r.rows('SELECT status FROM take')[0]!.status as string,
        body: JSON.parse(String(o.body)),
      };
      return ok200;
    });
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'generating', providerJobId: 'cgt-placeholder-1' });

    expect(atRequest!.attempt).toBe('submitting');
    expect(atRequest!.take).toBe('submitting');
    expect(atRequest!.job).toHaveLength(1);
    expect(atRequest!.job[0]).toMatchObject({ attempt_id: r.attemptId, provider: 'byteplus', model_id: 'seedance-2.5', mode: 'async', provider_job_id: null, submit_started_at: NOW, terminal: 0 });
    expect(atRequest!.job[0]!.idem_key).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(atRequest!.body).toEqual({
      model: 'dreamina-seedance-2-5-260628',
      content: [{ type: 'text', text: 'A fox runs across a rooftop at dusk' }],
      resolution: '480p',
      draft: true,
      ratio: '16:9',
      duration: 5,
      generate_audio: true,
      return_last_frame: true,
      watermark: false,
      execution_expires_after: 172800,
    });

    expect(r.rows('SELECT * FROM job')[0]).toMatchObject({ provider_job_id: 'cgt-placeholder-1', provider_expires_at: NOW + 172_800_000, terminal: 0 });
    expect(r.rows('SELECT * FROM attempt')[0]).toMatchObject({ state: 'generating', submitted_at: NOW, error_json: null });
    expect(r.rows('SELECT status FROM take')[0]!.status).toBe('generating');
    expect(r.rows("SELECT status FROM stage_record WHERE subject_type='shot' AND stage='shot'")).toEqual([{ status: 'generating' }]);
    expect(r.events.map((e) => (e.data as { state?: string }).state)).toEqual(['submitting', 'generating']);
  });

  it('connect error (before send) -> waiting, job removed so the attempt can submit again', async () => {
    const r = await boot();
    r.pool.intercept(CREATE).replyWithError(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out.state).toBe('waiting');
    expect(r.rows('SELECT * FROM job')).toEqual([]);
    expect(r.rows('SELECT state, error_json FROM attempt')[0]).toEqual({ state: 'waiting', error_json: null });
    expect(r.rows('SELECT status FROM take')[0]!.status).toBe('waiting');
    // and a second submit works with a fresh idem_key
    r.pool.intercept(CREATE).reply(200, ok200);
    expect((await submitAttempt(r.ctx, r.attemptId)).state).toBe('generating');
  });

  it('socket reset after the request was written -> unknown submit_unconfirmed, job kept without provider id', async () => {
    const r = await boot();
    r.pool.intercept(CREATE).replyWithError(new errors.SocketError('other side closed'));
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'unknown', error: { code: 'submit_unconfirmed', retryable: false, message: 'Submit not confirmed: the provider may have started this generation' } });
    expect(r.rows('SELECT provider_job_id, terminal FROM job')).toEqual([{ provider_job_id: null, terminal: 0 }]);
    const a = r.rows('SELECT state, error_json, finished_at FROM attempt')[0]!;
    expect(a.state).toBe('unknown');
    expect(JSON.parse(a.error_json as string)).toMatchObject({ code: 'submit_unconfirmed' });
    expect(a.finished_at).toBeNull();
    expect(r.rows('SELECT status FROM take')[0]!.status).toBe('unknown');
  });

  it('header timeout after send -> unknown, not waiting', async () => {
    const r = await boot();
    r.pool.intercept(CREATE).replyWithError(new errors.HeadersTimeoutError());
    expect((await submitAttempt(r.ctx, r.attemptId)).state).toBe('unknown');
  });

  it('definitive 4xx -> failed with the mapped error; job terminal; not billed', async () => {
    const r = await boot();
    r.pool.intercept(CREATE).reply(400, { error: { code: 'InputTextSensitiveContentDetected', message: 'Blocked. Request id: abc123' }, request_id: 'abc123' });
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'failed', error: { code: 'content_rejected', providerCode: 'InputTextSensitiveContentDetected' } });
    const a = r.rows('SELECT state, error_json, finished_at FROM attempt')[0]!;
    expect(a).toMatchObject({ state: 'failed', finished_at: NOW });
    expect(JSON.parse(a.error_json as string).code).toBe('content_rejected');
    expect(r.rows('SELECT terminal FROM job')).toEqual([{ terminal: 1 }]);
    expect(r.rows('SELECT status, finished_at FROM take')[0]).toEqual({ status: 'failed', finished_at: NOW });
    expect(r.rows("SELECT status FROM stage_record WHERE subject_type='shot' AND stage='shot'")).toEqual([{ status: 'failed' }]);
  });

  it('the API key never reaches error_json or events after a failed create', async () => {
    const r = await boot();
    r.pool.intercept(CREATE).reply(400, { error: { code: 'InvalidParameter', message: 'rejected key placeholder-key here' } });
    await submitAttempt(r.ctx, r.attemptId);
    expect(JSON.stringify(r.rows('SELECT error_json FROM attempt'))).not.toContain('placeholder-key');
    expect(JSON.stringify(r.events)).not.toContain('placeholder-key');
    expect(JSON.stringify(r.rows('SELECT error_json FROM attempt'))).toContain('<REDACTED>');
  });

  it('5xx -> unknown and exactly one request (a create is never auto-retried)', async () => {
    const r = await boot();
    let calls = 0;
    r.pool.intercept(CREATE).reply(503, () => (calls++, { error: { code: 'ServerOverloaded', message: 'busy' } }));
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'unknown', error: { code: 'submit_unconfirmed', providerCode: 'ServerOverloaded' } });
    expect(calls).toBe(1);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('unknown');
  });

  it('2xx without id -> unknown', async () => {
    const r = await boot();
    r.pool.intercept(CREATE).reply(200, { model: 'x' });
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'unknown', error: { code: 'submit_unconfirmed' } });
    expect(r.rows('SELECT provider_job_id FROM job')).toEqual([{ provider_job_id: null }]);
  });

  it('429 -> waiting with next_retry_at from Retry-After, job removed', async () => {
    const r = await boot();
    r.pool.intercept(CREATE).reply(429, {}, { headers: { 'retry-after': '7' } });
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'waiting', nextRetryAt: NOW + 7000, error: { code: 'rate_limited' } });
    expect(r.rows('SELECT state, next_retry_at FROM attempt')[0]).toEqual({ state: 'waiting', next_retry_at: NOW + 7000 });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
  });

  it('no saved key (never sent) -> failed auth_invalid', async () => {
    const r = await boot({ key: null });
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'failed', error: { code: 'auth_invalid' } });
  });

  it('invalid settings (unknown ratio) -> failed invalid_request before any job or HTTP call', async () => {
    const r = await boot({ settings: { ratio: '99:1' } });
    const out = await submitAttempt(r.ctx, r.attemptId); // MockAgent has no interceptor: an HTTP call would throw
    expect(out).toMatchObject({ state: 'failed', error: { code: 'invalid_request' } });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('failed');
    expect(r.rows('SELECT status FROM take')[0]!.status).toBe('failed');
  });

  it('missing resolution in the saved request -> failed invalid_request', async () => {
    const r = await boot();
    r.open.tx((tx) => {
      const t = tx.sqlite.prepare('SELECT request_json FROM take').get() as { request_json: string };
      const j = JSON.parse(t.request_json) as { settings: Record<string, unknown> };
      delete j.settings['resolution'];
      tx.sqlite.prepare('UPDATE take SET request_json = ?').run(JSON.stringify(j));
    });
    expect((await submitAttempt(r.ctx, r.attemptId)).error?.code).toBe('invalid_request');
  });

  it('unparseable request_json -> failed invalid_request', async () => {
    const r = await boot();
    r.open.tx((tx) => void tx.sqlite.prepare("UPDATE take SET request_json = '{not json'").run());
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'failed', error: { code: 'invalid_request' } });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
  });

  it('a model without a registered adapter -> failed model_unavailable', async () => {
    const r = await boot();
    const out = await submitAttempt({ ...r.ctx, adapterFor: () => undefined }, r.attemptId);
    expect(out).toMatchObject({ state: 'failed', error: { code: 'model_unavailable' } });
  });

  it('refuses unknown attempts and attempts that are not waiting', async () => {
    const r = await boot();
    await expect(submitAttempt(r.ctx, 'nope')).rejects.toBeInstanceOf(KineErrorException);
    r.pool.intercept(CREATE).reply(200, ok200);
    await submitAttempt(r.ctx, r.attemptId);
    const e = await submitAttempt(r.ctx, r.attemptId).catch((x: unknown) => x);
    expect((e as KineErrorException).kine.code).toBe('invalid_request');
    expect(r.rows('SELECT * FROM job')).toHaveLength(1);
  });
});

// ---- sync arm (Task 2.05, Q-2-47): a `completed` result from a sync adapter ----
const IMAGES = { path: '/api/v3/images/generations', method: 'POST' as const };
const fxSd = (name: string): { response: { status: number; headers?: Record<string, string>; body: object } } =>
  JSON.parse(readFileSync(join(__dirname, '../../test/fixtures/byteplus/seedream-5.5', `${name}.json`), 'utf8')) as { response: { status: number; headers?: Record<string, string>; body: object } };
const SHEET_REL = 'sheets/characters/ali/default/sheet_v01.png';

/** A sheet-shaped take (request_json per 2.06: prompt, settings, relPath, assetRole) on the Seedream manifest. */
async function bootSync(): Promise<Rig> {
  const r = await boot();
  const agent = new MockAgent();
  agent.disableNetConnect();
  const secrets: SecretStore = { get: async () => 'placeholder-key' };
  const adapter = createSeedreamAdapter(seedream, createBytePlusClient({ secrets, dispatcher: agent }), { now: () => NOW, secrets });
  r.open.tx((tx) => {
    const settings = Object.fromEntries(seedream.params.map((p) => [p.key, p.default]));
    const request = { prompt: 'Character sheet of Ali', modelId: seedream.id, provider: 'byteplus', settings: { ...settings, size: '2560x1440' }, relPath: SHEET_REL, assetRole: 'sheet' };
    tx.sqlite.prepare("UPDATE take SET model_id = ?, provider = 'byteplus', request_json = ?").run(seedream.id, JSON.stringify(request));
  });
  return { ...r, pool: agent.get('https://ark.ap-southeast.bytepluses.com'), ctx: { ...r.ctx, adapterFor: (id) => (id === seedream.id ? adapter : undefined) } };
}

describe('submitAttempt sync arm', () => {
  it('url result: job mode sync saved before the call; attempt -> downloading (sync_url), job terminal, result returned, URL only in memory', async () => {
    const r = await bootSync();
    let atRequest: { job: Record<string, unknown>[]; attempt: string; body: unknown } | undefined;
    r.pool.intercept(IMAGES).reply(200, (o) => {
      atRequest = { job: r.rows('SELECT * FROM job'), attempt: r.rows('SELECT state FROM attempt')[0]!.state as string, body: JSON.parse(String(o.body)) };
      return fxSd('submit-ok-url').response.body;
    });
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(atRequest!.attempt).toBe('submitting');
    expect(atRequest!.job[0]).toMatchObject({ mode: 'sync', provider: 'byteplus', model_id: 'seedream-5.5', provider_job_id: null, terminal: 0, submit_started_at: NOW });
    expect(atRequest!.body).toMatchObject({ model: 'dola-seedream-5-5-261028', prompt: 'Character sheet of Ali', size: '2560x1440', response_format: 'url' });
    expect(out).toMatchObject({ state: 'completed', result: { outputs: [{ url: expect.stringMatching(/^https:/), mime: 'image/png' }], usage: { generated_images: 1 } } });
    expect(r.rows('SELECT * FROM job')[0]).toMatchObject({ mode: 'sync', terminal: 1, provider_job_id: null, result_url_expires_at: NOW + 86_400_000 });
    expect(r.rows('SELECT * FROM attempt')[0]).toMatchObject({ state: 'downloading', submitted_at: NOW, finished_at: null, error_json: null });
    expect(r.rows('SELECT status, usage_json FROM take')[0]).toEqual({ status: 'downloading', usage_json: JSON.stringify({ generated_images: 1, output_tokens: 14400, total_tokens: 14400 }) });
    expect(r.events.map((e) => (e.data as { state?: string }).state)).toEqual(['submitting', 'downloading']);
    // the result URL is in no row and no event
    const all = JSON.stringify([r.rows('SELECT * FROM job'), r.rows('SELECT * FROM attempt'), r.rows('SELECT * FROM take'), r.events]);
    expect(all).not.toContain('result.example.invalid');
  });

  it('b64 result: the attempt stays submitting until the file is committed; job terminal; result returned', async () => {
    const r = await bootSync();
    r.pool.intercept(IMAGES).reply(200, fxSd('submit-ok-b64').response.body);
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'completed', result: { outputs: [{ b64: expect.stringMatching(/^iVBOR/), mime: 'image/png' }] } });
    expect(r.rows('SELECT mode, terminal, result_url_expires_at FROM job')).toEqual([{ mode: 'sync', terminal: 1, result_url_expires_at: null }]);
    expect(r.rows('SELECT state, submitted_at, finished_at FROM attempt')[0]).toEqual({ state: 'submitting', submitted_at: NOW, finished_at: null });
    expect(r.rows('SELECT status FROM take')[0]!.status).toBe('submitting');
    expect(JSON.stringify(r.events)).not.toContain('iVBOR');
  });

  it('timeout after send -> unknown (no reconcile): job kept non-terminal, exactly one request', async () => {
    const r = await bootSync();
    r.pool.intercept(IMAGES).replyWithError(new errors.HeadersTimeoutError());
    const out = await submitAttempt(r.ctx, r.attemptId); // a second request would throw: no interceptor is left
    expect(out).toMatchObject({ state: 'unknown', error: { code: 'submit_unconfirmed' } });
    expect(r.rows('SELECT mode, terminal, provider_job_id FROM job')).toEqual([{ mode: 'sync', terminal: 0, provider_job_id: null }]);
    expect(r.rows('SELECT state FROM attempt')[0]!.state).toBe('unknown');
  });

  it('2xx without an image -> unknown (maybe billed, DL-29)', async () => {
    const r = await bootSync();
    r.pool.intercept(IMAGES).reply(200, { data: [] });
    expect(await submitAttempt(r.ctx, r.attemptId)).toMatchObject({ state: 'unknown', error: { code: 'submit_unconfirmed' } });
    expect(r.rows('SELECT terminal FROM job')).toEqual([{ terminal: 0 }]);
  });

  it.each([
    ['invalid-parameter', 'failed', 'invalid_request'],
    ['sensitive-content', 'failed', 'content_rejected'],
  ])('%s fixture -> %s / %s (DL-29 classification unchanged for sync)', async (name, state, code) => {
    const r = await bootSync();
    const f = fxSd(name).response;
    r.pool.intercept(IMAGES).reply(f.status, f.body);
    expect(await submitAttempt(r.ctx, r.attemptId)).toMatchObject({ state, error: { code } });
    expect(r.rows('SELECT terminal FROM job')).toEqual([{ terminal: 1 }]);
  });

  it('auth-invalid fixture -> waiting as provider_paused, job removed, provider named (S6-T05 replaces failed / auth_invalid)', async () => {
    const r = await bootSync();
    const f = fxSd('auth-invalid').response;
    r.pool.intercept(IMAGES).reply(f.status, f.body);
    expect(await submitAttempt(r.ctx, r.attemptId)).toMatchObject({ state: 'waiting', error: { code: 'auth_invalid' }, pausedProvider: { provider: 'byteplus', code: 'auth_invalid' } });
    expect(r.rows('SELECT state, pause_reason FROM attempt')).toEqual([{ state: 'waiting', pause_reason: 'provider_paused' }]);
    expect(r.rows('SELECT * FROM job')).toEqual([]);
  });

  it('rate-limited fixture -> waiting with Retry-After, job removed (nothing created)', async () => {
    const r = await bootSync();
    const f = fxSd('rate-limited').response;
    r.pool.intercept(IMAGES).reply(f.status, f.body, { headers: f.headers ?? {} });
    expect(await submitAttempt(r.ctx, r.attemptId)).toMatchObject({ state: 'waiting', nextRetryAt: NOW + 3000, error: { code: 'rate_limited' } });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
  });

  it('a pre-flight block (bad size) fails the attempt before any job or HTTP call', async () => {
    const r = await bootSync();
    r.open.tx((tx) => {
      const t = tx.sqlite.prepare('SELECT request_json FROM take').get() as { request_json: string };
      const j = JSON.parse(t.request_json) as { settings: Record<string, unknown> };
      j.settings['size'] = '10x10';
      tx.sqlite.prepare('UPDATE take SET request_json = ?').run(JSON.stringify(j));
    });
    expect(await submitAttempt(r.ctx, r.attemptId)).toMatchObject({ state: 'failed', error: { code: 'invalid_request' } });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
  });

  it('an async adapter that returns completed is still treated as unconfirmed (slice-1 behaviour kept)', async () => {
    const r = await boot();
    const base = r.ctx.adapterFor(manifest.id)!;
    const odd: ModelAdapter = Object.create(base, { submit: { value: async () => ({ kind: 'completed', result: { outputs: [{ url: 'https://x.invalid/a', mime: 'x' }] } }) } }) as ModelAdapter;
    expect(await submitAttempt({ ...r.ctx, adapterFor: () => odd }, r.attemptId)).toMatchObject({ state: 'unknown' });
  });
});

// ---- references (V13-T01): saved request refs reach the payload and the per-model limits bite before any HTTP call ----
describe('submitAttempt references', () => {
  const PNG = Buffer.from('png-bytes');
  const put = (r: Rig, rel: string, bytes: Buffer = PNG): void => {
    mkdirSync(join(r.open.root, rel, '..'), { recursive: true });
    writeFileSync(join(r.open.root, rel), bytes);
  };
  const setRefs = (r: Rig, references: unknown[]): void =>
    r.open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT request_json FROM take').get() as { request_json: string };
      tx.sqlite.prepare('UPDATE take SET request_json = ?').run(JSON.stringify({ ...JSON.parse(row.request_json), references }));
    });
  const asset = (r: Rig, id: string, rel: string): void =>
    void r.open.tx((tx) =>
      tx.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at,mime,width,height,size_bytes) VALUES (?,'image','import',?,'ready','imported',1,'image/png',1000,1000,9)").run(id, rel),
    );
  let called = false;
  const noCall = (r: Rig) => r.pool.intercept(IMAGES).reply(200, () => { called = true; return {}; });
  const b64 = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;

  it('Seedream sheet revise sends the primary reference first as `image`', async () => {
    const r = await bootSync();
    put(r, 'sheets/a.png', Buffer.from('A'));
    put(r, 'sheets/b.png', Buffer.from('B'));
    r.open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT request_json FROM take').get() as { request_json: string };
      tx.sqlite.prepare('UPDATE take SET request_json = ?').run(JSON.stringify({ ...JSON.parse(row.request_json), references: [{ relPath: 'sheets/a.png', mime: 'image/png' }, { relPath: 'sheets/b.png', mime: 'image/png' }] }));
    });
    let body: { image?: unknown } = {};
    r.pool.intercept(IMAGES).reply(200, (o) => {
      body = JSON.parse(String(o.body));
      return fxSd('submit-ok-url').response.body;
    });
    expect((await submitAttempt(r.ctx, r.attemptId)).state).toBe('completed');
    expect(body.image).toEqual([b64(Buffer.from('A')), b64(Buffer.from('B'))]);
  });

  it('Seedream: more references than the manifest allows fails pre-flight: no job row, no HTTP call', async () => {
    const r = await bootSync();
    put(r, 'sheets/a.png');
    noCall(r);
    r.open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT request_json FROM take').get() as { request_json: string };
      const refs = Array.from({ length: 11 }, () => ({ relPath: 'sheets/a.png', mime: 'image/png' }));
      tx.sqlite.prepare('UPDATE take SET request_json = ?').run(JSON.stringify({ ...JSON.parse(row.request_json), references: refs }));
    });
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'failed', error: { code: 'invalid_request' } });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
    expect(called).toBe(false);
  });

  it('a file over the per-file byte limit fails pre-flight with no job row', async () => {
    const r = await bootSync();
    put(r, 'sheets/big.png', Buffer.alloc(seedream.capabilities.refs.imageMaxBytes + 1));
    noCall(r);
    setRefs(r, [{ relPath: 'sheets/big.png', mime: 'image/png' }]);
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'failed', error: { code: 'invalid_request', message: expect.stringContaining('MB') } });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
    expect(called).toBe(false);
  });

  it('a missing reference file fails the attempt with a plain message', async () => {
    const r = await bootSync();
    setRefs(r, [{ relPath: 'sheets/gone.png', mime: 'image/png' }]);
    const out = await submitAttempt(r.ctx, r.attemptId);
    expect(out).toMatchObject({ state: 'failed', error: { message: 'Image 1 is missing on disk, so the request was not sent' } });
    expect(r.rows('SELECT * FROM job')).toEqual([]);
  });

  it('Seedance studio take sends reference_image items in token order', async () => {
    const r = await boot();
    put(r, 'refs/1.png', Buffer.from('1'));
    put(r, 'refs/2.png', Buffer.from('2'));
    asset(r, 'as1', 'refs/1.png');
    asset(r, 'as2', 'refs/2.png');
    setRefs(r, [{ assetId: 'as1', kind: 'image', role: 'reference' }, { assetId: 'as2', kind: 'image', role: 'reference' }]);
    let body: { content?: unknown[] } = {};
    r.pool.intercept(CREATE).reply(200, (o) => {
      body = JSON.parse(String(o.body));
      return ok200;
    });
    expect((await submitAttempt(r.ctx, r.attemptId)).state).toBe('generating');
    expect(body.content?.slice(1)).toEqual([
      { type: 'image_url', image_url: { url: b64(Buffer.from('1')) }, role: 'reference_image' },
      { type: 'image_url', image_url: { url: b64(Buffer.from('2')) }, role: 'reference_image' },
    ]);
  });

  async function characterSheet(withIdentity: boolean): Promise<unknown[]> {
    const r = await boot();
    put(r, 'refs/1.png');
    asset(r, 'as1', 'refs/1.png');
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sub','character','Ali','ali','n1')").run();
      tx.sqlite.prepare("INSERT INTO look (id,subject_id,name,slug,locked_sheet_asset_id) VALUES ('lk','sub','Default','default','as1')").run();
      if (withIdentity)
        tx.sqlite.prepare("INSERT INTO identity (id,look_id,provider,kind,external_id,status,source_asset_id,created_at,updated_at) VALUES ('id1','lk','byteplus','byteplus_asset','Asset-1','active','as1',1,1)").run();
    });
    setRefs(r, [{ assetId: 'as1', kind: 'image', role: 'reference' }]);
    let body: { content: unknown[] } = { content: [] };
    r.pool.intercept(CREATE).reply(200, (o) => {
      body = JSON.parse(String(o.body));
      return ok200;
    });
    const out = await submitAttempt(r.ctx, r.attemptId);
    if (out.state === 'failed') throw new Error(out.error?.message);
    return body.content;
  }
  it('Seedance: a character sheet without an active identity is omitted (DL-05)', async () => {
    expect(await characterSheet(false)).toHaveLength(1); // text only
  });
  it('Seedance: a character sheet with an active identity goes as asset://', async () => {
    expect((await characterSheet(true))[1]).toEqual({ type: 'image_url', image_url: { url: 'asset://Asset-1' }, role: 'reference_image' });
  });
});
