// Seedream 5.5 adapter contract tests (Task 2.05): request golden, url/b64 results, mapped errors, 180 s timeout, limiter.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ModelManifestSchema } from '@kine/schema';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { KineErrorException } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { createLimiter, manifestLimits } from '../../tracker/limiter';
import { metaOf } from '../http';
import type { GenerationRequest, ModelAdapter } from '../types';
import { checkManifestConsistency } from '../../catalog';
import { createBytePlusClient, type BytePlusClient } from './client';
import { manifest } from './models/seedream-5-5';
import { createSeedreamAdapter, SYNC_TIMEOUT_MS, type SeedreamRequest } from './seedream';

type Fx = { response?: { status: number; headers?: Record<string, string>; body: unknown }; request?: { body?: unknown }; expect?: { code: string; providerCode?: string } };
const fx = (name: string): Fx =>
  JSON.parse(readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/byteplus/seedream-5.5', `${name}.json`), 'utf8')) as Fx;

const KEY = 'placeholder-key-do-not-leak';
const NOW = 1_795_000_000_000;
const CREATE = { path: '/api/v3/images/generations', method: 'POST' as const };
const SIGNAL = new AbortController().signal;

function setup(client?: (c: BytePlusClient) => BytePlusClient) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get('https://ark.ap-southeast.bytepluses.com');
  const secrets: SecretStore = { get: async () => KEY };
  const base = createBytePlusClient({ secrets, dispatcher: agent });
  const adapter = createSeedreamAdapter(manifest, client ? client(base) : base, { now: () => NOW, secrets });
  return { agent, pool, adapter };
}

const defaults = (): Record<string, unknown> => Object.fromEntries(manifest.params.map((p) => [p.key, p.default]));
const reqOf = (over: Record<string, unknown> = {}, extra: Partial<SeedreamRequest> = {}): SeedreamRequest => ({
  modelId: manifest.id,
  modes: [],
  params: { ...defaults(), size: '2560x1440', ...over },
  refs: { images: 0, videos: 0, audios: 0 },
  prompt: 'Character sheet of Ali, three views',
  ...extra,
});
const issues = (r: GenerationRequest) => setup().adapter.validate(r);
const errOf = async (p: Promise<unknown>): Promise<KineErrorException> => {
  const e = await p.then(() => undefined, (x: unknown) => x);
  expect(e).toBeInstanceOf(KineErrorException);
  return e as KineErrorException;
};

describe('seedream-5.5 manifest', () => {
  it('is zod-valid and its defaults satisfy its rules (14 §2 / 05 §4)', () => {
    const m = ModelManifestSchema.parse(manifest);
    expect(checkManifestConsistency(m)).toEqual([]);
    expect(m.sources.length).toBeGreaterThan(0);
  });
  it('carries the spec values (06 §1 row 5, §2.2; Q-2-24, Q-2-63)', () => {
    expect(manifest).toMatchObject({
      id: 'seedream-5.5',
      provider: 'byteplus',
      providerModelId: 'dola-seedream-5-5-261028',
      endpoint: '/images/generations',
      family: 'seedream',
      modality: 'image',
      status: 'ga',
    });
    expect(manifest.capabilities.refs).toMatchObject({ images: 10, videos: 0, audios: 0, elements: 0, imageMaxBytes: 31_457_280, requestMaxBytes: null });
    expect(manifest.capabilities.seed).toEqual({ supported: false });
    expect(manifest.capabilities.draft).toEqual({ kind: 'none' });
    expect(manifest.capabilities.identity).toEqual({ kind: 'none' });
    expect(manifest.limits).toEqual({ rpm: 500, concurrencyDefault: 4, concurrencyMax: 16, dependsOnAccount: true });
    expect(manifest.latency.baseSec).toBe(20);
    expect(manifest.sources).toEqual([
      'https://docs.byteplus.com/docs/en/modelark/image-generation-api.md',
      'https://docs.byteplus.com/docs/en/modelark/model-list.md',
      'https://docs.byteplus.com/en/docs/modelark/image-generation-api',
    ]);
  });
  it('param defaults: size 2K, png, watermark false, response_format url fixed, background opaque (06 §2.2)', () => {
    const byKey = Object.fromEntries(manifest.params.map((p) => [p.key, p]));
    expect(Object.keys(byKey)).toEqual(['size', 'output_format', 'watermark', 'response_format', 'background']);
    expect(byKey['size']!.default).toBe('2K');
    expect(byKey['output_format']!.options?.map((o) => o.value)).toEqual(['png', 'jpeg']);
    expect(byKey['watermark']!.default).toBe(false);
    expect(byKey['response_format']).toMatchObject({ default: 'url', fixed: true });
    expect(byKey['background']!.options?.map((o) => o.value)).toEqual(['auto', 'opaque', 'transparent']);
    expect(byKey['background']!.default).toBe('opaque');
    expect(manifest.rules.map((r) => r.id)).toEqual(['SD-1', 'SD-2']);
  });
  it('lists every unconfirmed value in unverified[] (DL-32, Q-2-63)', () => {
    expect([...manifest.unverified].sort()).toEqual(
      [
        'status',
        'params.size',
        'params.output_format',
        'params.watermark',
        'limits.concurrencyDefault',
        'limits.concurrencyMax',
        'limits.dependsOnAccount',
        'capabilities.refs.requestMaxBytes',
        'capabilities.refs.imageTransport',
        'capabilities.prompt.maxChars',
        'latency',
      ].sort(),
    );
  });
});

describe('SeedreamAdapter.buildPayload', () => {
  it('golden body for a sheet request', () => {
    expect(setup().adapter.buildPayload(reqOf(), [])).toEqual(fx('create-sheet.request').request!.body);
  });
  it('is sync, pure, and never sends a seed', () => {
    const { adapter } = setup();
    expect(adapter.mode).toBe('sync');
    const r = reqOf({ seed: 42 });
    const before = JSON.stringify(r);
    const p = adapter.buildPayload(r, []);
    expect(p).not.toHaveProperty('seed');
    expect(JSON.stringify(r)).toBe(before);
    expect(adapter.buildPayload(r, [])).toEqual(p);
  });
  it('sends transparent and auto backgrounds, and jpeg (M-8 contract)', () => {
    const { adapter } = setup();
    expect(adapter.buildPayload(reqOf({ background: 'transparent' }), [])).toMatchObject({ background: 'transparent' });
    expect(adapter.buildPayload(reqOf({ background: 'auto' }), [])).toMatchObject({ background: 'auto' });
    expect(adapter.buildPayload(reqOf({ output_format: 'jpeg' }), [])).toMatchObject({ output_format: 'jpeg' });
  });
  it('always sends response_format url, whatever the caller passes (fixed, Q-2-1)', () => {
    expect(setup().adapter.buildPayload(reqOf({ response_format: 'b64_json' }), [])).toMatchObject({ response_format: 'url' });
  });
  it('sends refs in `image`: a string for one, an array for several (R-P4)', () => {
    const { adapter } = setup();
    const ref = (n: number) => ({ kind: 'image' as const, token: `Image ${n}`, url: `https://ref.example.invalid/${n}.png` });
    expect(adapter.buildPayload(reqOf({}, { refs: { images: 1, videos: 0, audios: 0 } }), [ref(1)])).toMatchObject({ image: 'https://ref.example.invalid/1.png' });
    expect(adapter.buildPayload(reqOf({}, { refs: { images: 2, videos: 0, audios: 0 } }), [ref(1), ref(2)])).toMatchObject({
      image: ['https://ref.example.invalid/1.png', 'https://ref.example.invalid/2.png'],
    });
    expect(adapter.buildPayload(reqOf(), [])).not.toHaveProperty('image');
  });
  it('refuses a missing prompt and a blocking request', () => {
    const { adapter } = setup();
    const noPrompt: SeedreamRequest = { ...reqOf(), prompt: undefined as unknown as string };
    delete (noPrompt as { prompt?: string }).prompt;
    expect(() => adapter.buildPayload(noPrompt, [])).toThrow(/prompt/);
    expect(() => adapter.buildPayload(reqOf({ size: '100x100' }), [])).toThrow(/size/i);
  });
});

describe('SeedreamAdapter.validate', () => {
  const blocks = (r: GenerationRequest) => issues(r).filter((i) => i.severity === 'block');
  it('accepts the tiers and a custom WxH inside 921,600-8,294,400 px, ratio 1/16-16', () => {
    for (const size of ['1K', '1.5K', '2K', '2560x1440', '1024x900', '960x960', '3840x2160']) expect(blocks(reqOf({ size })), size).toEqual([]);
  });
  it('blocks sizes outside the range, off-ratio, malformed or unknown tiers', () => {
    for (const size of ['1000x900', '3840x2161', '959x960', '16000x400', '4K', '2560*1440', '']) expect(blocks(reqOf({ size })).length, size).toBeGreaterThan(0);
  });
  it('SD-1: 10 refs pass, 11 block', () => {
    expect(blocks(reqOf({}, { refs: { images: 10, videos: 0, audios: 0 } }))).toEqual([]);
    expect(blocks(reqOf({}, { refs: { images: 11, videos: 0, audios: 0 } })).map((i) => i.ruleId)).toContain('SD-1');
  });
  it('SD-2: a seed is a warning, not a block', () => {
    expect(issues(reqOf({ seed: 1 })).filter((i) => i.ruleId === 'SD-2').map((i) => i.severity)).toEqual(['warn']);
  });
  it('blocks an empty prompt, an invalid enum and a non-boolean watermark', () => {
    expect(blocks(reqOf({}, { prompt: '  ' })).map((i) => i.ruleId)).toContain('PROMPT');
    expect(blocks(reqOf({ background: 'glass' })).length).toBeGreaterThan(0);
    expect(blocks(reqOf({ output_format: 'gif' })).length).toBeGreaterThan(0);
    expect(blocks(reqOf({ watermark: 'no' })).length).toBeGreaterThan(0);
  });
  it('the 2,000-char prompt cap is a soft warning (UNVERIFIED, 06 §2.2)', () => {
    expect(issues(reqOf({}, { prompt: 'a'.repeat(2000) })).filter((i) => i.ruleId === 'PROMPT')).toEqual([]);
    expect(issues(reqOf({}, { prompt: 'a'.repeat(2001) })).filter((i) => i.ruleId === 'PROMPT').map((i) => i.severity)).toEqual(['warn']);
  });
});

describe('SeedreamAdapter.submit', () => {
  it('url result: POSTs the golden body with the 180 s timeout and returns completed with the 24 h expiry and raw usage', async () => {
    const seen: Array<{ method: string; path: string; opts?: { timeoutMs?: number } }> = [];
    const { pool, adapter } = setup((c) => ({
      ...c,
      request: (method, path, opts) => {
        seen.push({ method, path, ...(opts ? { opts } : {}) });
        return c.request(method, path, opts);
      },
    }));
    let body: unknown;
    pool.intercept(CREATE).reply(200, (o) => {
      body = JSON.parse(String(o.body));
      return fx('submit-ok-url').response!.body as object;
    });
    const res = await adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL });
    expect(body).toEqual(fx('create-sheet.request').request!.body);
    expect(seen).toEqual([{ method: 'POST', path: '/images/generations', opts: expect.objectContaining({ timeoutMs: SYNC_TIMEOUT_MS }) }]);
    expect(SYNC_TIMEOUT_MS).toBe(180_000);
    expect(res).toEqual({
      kind: 'completed',
      result: {
        outputs: [{ url: 'https://result.example.invalid/seedream/placeholder-1.png', mime: 'image/png' }],
        urlExpiresAt: NOW + 24 * 60 * 60 * 1000,
        usage: { generated_images: 1, output_tokens: 14400, total_tokens: 14400 },
      },
    });
  });

  it('b64 result: returns the base64 payload without a url or expiry; jpeg maps to image/jpeg', async () => {
    const { pool, adapter } = setup();
    pool.intercept(CREATE).reply(200, fx('submit-ok-b64').response!.body as object);
    const res = await adapter.submit(adapter.buildPayload(reqOf({ output_format: 'jpeg' }), []), { idemKey: 'k', signal: SIGNAL });
    expect(res).toMatchObject({ kind: 'completed', result: { outputs: [{ b64: expect.stringMatching(/^iVBOR/), mime: 'image/jpeg' }], usage: { generated_images: 1 } } });
    if (res.kind !== 'completed') throw new Error('unreachable');
    expect(res.result.outputs[0]).not.toHaveProperty('url');
    expect(res.result).not.toHaveProperty('urlExpiresAt');
  });

  it.each([
    ['invalid-parameter', 'invalid_request', 400],
    ['sensitive-content', 'content_rejected', 400],
    ['rate-limited', 'rate_limited', 429],
    ['auth-invalid', 'auth_invalid', 401],
  ])('maps the %s fixture to %s with the HTTP status in the error meta (C14 mapper)', async (name, code, status) => {
    const f = fx(name);
    const { pool, adapter } = setup();
    pool.intercept(CREATE).reply(f.response!.status, f.response!.body as object, f.response!.headers ? { headers: f.response!.headers } : {});
    const e = await errOf(adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL }));
    expect(e.kine.code).toBe(code);
    expect(e.kine.code).toBe(f.expect!.code);
    expect(e.kine.providerCode).toBe(f.expect!.providerCode);
    expect(metaOf(e)).toMatchObject({ phase: 'after_send', status });
  });

  it('a timeout after the request left maps to timeout / after_send (the submitter makes it unknown)', async () => {
    const { pool, adapter } = setup();
    pool.intercept(CREATE).replyWithError(Object.assign(new Error('headers timeout'), { code: 'UND_ERR_HEADERS_TIMEOUT' }));
    const e = await errOf(adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL }));
    expect(e.kine.code).toBe('timeout');
    expect(metaOf(e)).toMatchObject({ phase: 'after_send' });
  });

  it.each([
    ['no data', {}],
    ['empty data', { data: [] }],
    ['only an item error', { data: [{ error: { code: 'InternalServiceError', message: 'x' } }] }],
    ['an item without url or b64', { data: [{ size: '1x1' }] }],
  ])('2xx with %s is submit_unconfirmed (maybe billed, DL-29)', async (_n, body) => {
    const { pool, adapter } = setup();
    pool.intercept(CREATE).reply(200, body);
    const e = await errOf(adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL }));
    expect(e.kine.code).toBe('submit_unconfirmed');
    expect(metaOf(e)).toMatchObject({ phase: 'after_send', status: 200 });
  });

  it('never leaks the API key or a result URL into an error', async () => {
    const { pool, adapter } = setup();
    pool.intercept(CREATE).reply(400, { error: { code: 'InvalidParameter', message: `bad ${KEY}` } });
    const e = await errOf(adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL }));
    expect(JSON.stringify(e.kine)).not.toContain(KEY);
  });
});

describe('SeedreamAdapter misc', () => {
  it('extractResult passes a result through and takes it from a status; getStatus has nothing to ask (07 §2)', async () => {
    const adapter: ModelAdapter = setup().adapter;
    const result = { outputs: [{ url: 'https://x.invalid/a.png', mime: 'image/png' }] };
    expect(adapter.extractResult(result)).toBe(result);
    expect(adapter.extractResult({ state: 'succeeded', raw: 'ok', result })).toBe(result);
    expect(() => adapter.extractResult({ state: 'running', raw: 'x' })).toThrow();
    expect((await adapter.getStatus(['a'])).size).toBe(0);
    expect(adapter.listForReconcile).toBeUndefined(); // sync: no reconcile (07 §8)
  });
});

describe('limiter with the seedream manifest (07 §5, Q-2-63)', () => {
  it('reads 4 slots and a 500 per minute bucket from the manifest', () => {
    expect(manifestLimits(manifest, '')).toEqual({ slotKey: 'byteplus|seedream-5.5', slots: 4, rpmKey: 'byteplus|seedream-5.5', rpm: 500 });
  });
  it('5 concurrent sheet jobs: 4 in flight, the 5th waits for a slot; the slot is free once the call returns', () => {
    let t = 0;
    const lim = createLimiter({ now: () => t });
    const spec = manifestLimits(manifest, '');
    for (let i = 0; i < 4; i++) expect(lim.tryAcquire(spec)).toEqual({ ok: true });
    expect(lim.tryAcquire(spec)).toEqual({ ok: false, reason: 'slots' });
    expect(lim.inUse(spec.slotKey)).toBe(4);
    lim.release(spec.slotKey); // a sync call returned
    expect(lim.inUse(spec.slotKey)).toBe(3);
    t += 1000;
    expect(lim.tryAcquire(spec)).toEqual({ ok: true });
  });
  it('enforces the 500 images per minute bucket: a drained bucket refills one token per 120 ms', () => {
    let t = 0;
    const lim = createLimiter({ now: () => t });
    const spec = manifestLimits(manifest, '');
    for (let i = 0; i < 4; i++) lim.tryAcquire(spec); // burst = slot count
    for (let i = 0; i < 4; i++) lim.release(spec.slotKey);
    expect(lim.tryAcquire(spec)).toEqual({ ok: false, reason: 'rpm', retryInMs: 120 }); // 60,000 ms / 500
    t += 120;
    expect(lim.tryAcquire(spec)).toEqual({ ok: true });
    t += 60_000;
    for (let i = 0; i < 3; i++) lim.release(spec.slotKey);
    for (let i = 0; i < 4; i++) expect(lim.tryAcquire(spec)).toEqual({ ok: true });
  });
});
