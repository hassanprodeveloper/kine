// Contract tests for the MiniMax client, error mapper, key test and manifests (S5-T20; 05 §1-§2, Key tests; 06 §1 rows 23-24, §3.3).
// Fixture is spec-derived, not recorded; no live provider calls.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ModelManifestSchema } from '@kine/schema';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { checkManifestConsistency } from '../../catalog';
import type { SecretStore } from '../../host/ports';
import type { EngineContext } from '../../modules';
import { discoverAfterSaves, discoverKeyTests } from '../key-tests';
import { createMinimaxClient, MINIMAX_BASE_URL } from './client';
import { mapMinimaxError } from './errors';
import { keyTest } from './key-test';
import { manifest as h3 } from './models/minimax-h3';
import { manifest as h3max } from './models/minimax-h3-max';

const fx = JSON.parse(
  readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/minimax/responses.json'), 'utf8'),
) as {
  listOk: unknown;
  errors: Record<string, { status: number; type: string; code?: number; mapped: string }>;
};

const KEY = 'placeholder-key-do-not-leak';
const secrets: SecretStore = { get: async () => KEY };
const json = { headers: { 'content-type': 'application/json' } };
const body = (e: { type: string; code?: number }) => ({ error: { type: e.type, ...(e.code !== undefined ? { code: e.code } : {}), message: 'm' } });

function setup() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get(MINIMAX_BASE_URL);
  return { pool, client: createMinimaxClient({ secrets, dispatcher: agent, now: () => 1 }) };
}

describe('minimax key test (05 Key tests)', () => {
  it('sends Bearer to GET /v2/query/video_generation?page_size=1; 200 is valid', async () => {
    const { pool, client } = setup();
    let seen: { auth?: unknown; path?: string } = {};
    pool.intercept({ path: '/v2/query/video_generation?page_size=1', method: 'GET' }).reply((o) => {
      seen = { auth: (o.headers as Record<string, string>)['authorization'], path: o.path };
      return { statusCode: 200, data: JSON.stringify(fx.listOk), responseOptions: json };
    });
    expect(await client.testKey()).toBe('valid');
    expect(seen.auth).toBe(`Bearer ${KEY}`);
  });

  it.each([
    ['401_1004', 'invalid'],
    ['401_2049', 'invalid'],
    ['402_1008', 'quota'],
    ['429_1002', 'rate_limited'],
  ])('error %s gives %s', async (id, outcome) => {
    const { pool, client } = setup();
    const e = fx.errors[id]!;
    pool.intercept({ path: '/v2/query/video_generation?page_size=1', method: 'GET' }).reply(e.status, body(e), json);
    expect(await client.testKey('candidate')).toBe(outcome);
  });

  it('no saved key gives no_key', async () => {
    const agent = new MockAgent();
    agent.disableNetConnect();
    const client = createMinimaxClient({ secrets: { get: async () => null }, dispatcher: agent });
    expect(await client.testKey()).toBe('no_key');
  });

  it('is discovered by glob and its hook clears the cached key', () => {
    expect([...discoverKeyTests().keys()]).toContain('minimax');
    expect([...discoverAfterSaves().keys()]).toContain('minimax');
    let candidate: string | undefined;
    const engine = { get: () => ({ testKey: async (k?: string) => ((candidate = k), 'valid'), clearKeyCache: () => undefined }) } as unknown as EngineContext;
    return keyTest(engine, 'abc').then((r) => {
      expect(r).toBe('valid');
      expect(candidate).toBe('abc');
    });
  });
});

describe('minimax error mapping (05 §2 MiniMax rows)', () => {
  it.each(Object.entries(fx.errors))('%s maps per the table', (_id, e) => {
    const k = mapMinimaxError(e.status, body(e), 'after_send', 0);
    expect(k.code).toBe(e.mapped);
    expect(k.provider).toBe('minimax');
  });
  it('redacts the key from provider text', () => {
    const k = mapMinimaxError(401, { error: { type: 'authorized_error', message: `bad ${KEY}` } }, 'after_send', 0, [KEY]);
    expect(JSON.stringify(k)).not.toContain(KEY);
  });
  it('rate limits and overload are retryable; auth is not', () => {
    expect(mapMinimaxError(429, body({ type: 'rate_limit_error', code: 1002 }), 'after_send', 0).retryable).toBe(true);
    expect(mapMinimaxError(401, body({ type: 'authorized_error', code: 1004 }), 'after_send', 0).retryable).toBe(false);
  });
});

describe('minimax error bodies as documented (wire §4, 2026-12-05)', () => {
  it('reads the internal code from the trailing (NNNN) of the message and ignores the string http_code', () => {
    const e = { type: 'error', error: { type: 'authorized_error', message: 'login fail: Please carry the API secret key (2049)', http_code: '401' }, request_id: 'r' };
    expect(mapMinimaxError(401, e, 'after_send', 0)).toMatchObject({ code: 'auth_invalid', providerCode: '2049' });
    const c = { error: { type: 'rate_limit_error', message: 'rate limit exceeded(task concurrency) (1045)', http_code: '429' } };
    expect(mapMinimaxError(429, c, 'after_send', 0)).toMatchObject({ code: 'rate_limited', providerCode: '1045', retryable: true });
  });
  it('a task error in a 200 response falls back to its http_code and base_resp', () => {
    expect(mapMinimaxError(200, { error: { message: 'x', http_code: '422' } }, 'after_send', 0).code).toBe('content_rejected');
    expect(mapMinimaxError(200, { base_resp: { status_code: 1008 }, error: { message: 'x' } }, 'after_send', 0).code).toBe('quota_exhausted');
  });
});

describe('minimax client tasks', () => {
  it('status uses GET /v2/query/video_generation/{task_id}', async () => {
    const { pool, client } = setup();
    pool.intercept({ path: '/v2/query/video_generation/t1', method: 'GET' }).reply(200, { task: { id: 't1' } }, json);
    expect(((await client.getTask('t1')).json as { task: { id: string } }).task.id).toBe('t1');
  });
});

describe('minimax manifests (06 §1 rows 23-24, §3.3)', () => {
  const all = [h3, h3max];
  it.each(all.map((m) => [m.id, m] as const))('%s parses and is self-consistent', (_id, m) => {
    const parsed = ModelManifestSchema.parse(m);
    expect(checkManifestConsistency(parsed)).toEqual([]);
    expect(parsed.provider).toBe('minimax');
    expect(parsed.endpoint).toBe('/v2/video_generation');
  });
  it('has the documented ranges and IDs', () => {
    expect([h3.providerModelId, h3.capabilities.durations?.min, h3.capabilities.durations?.max, h3.capabilities.resolutions]).toEqual(['MiniMax-H3', 4, 15, ['480P', '768P', '2K']]);
    expect([h3max.providerModelId, h3max.capabilities.durations?.min, h3max.capabilities.durations?.max, h3max.capabilities.resolutions]).toEqual(['MiniMax-H3-Max', 5, 15, ['480P', '768P']]);
    expect(h3.capabilities.prompt.maxChars).toBe(7000);
    expect(h3.capabilities.refs).toMatchObject({ images: 9, videos: 3, audios: 3, total: 12 });
  });
  it('only Max has prompt_expansion_mode, defaulting to disabled', () => {
    expect(h3.params.some((p) => p.key === 'prompt_expansion_mode')).toBe(false);
    expect(h3max.params.find((p) => p.key === 'prompt_expansion_mode')).toMatchObject({ default: 'disabled', providerField: 'extra.prompt_expansion_mode' });
  });
  it('every UNVERIFIED value is listed in unverified[] (DL-32)', () => {
    for (const m of all) expect(m.unverified).toEqual(expect.arrayContaining(['latency', 'limits.concurrencyDefault']));
    expect(h3max.unverified).toEqual(expect.arrayContaining(['limits.rpm', 'limits.concurrencyMax']));
  });
});
