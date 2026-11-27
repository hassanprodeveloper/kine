import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errors, MockAgent } from 'undici';
import { describe, expect, it, vi } from 'vitest';
import { KineErrorException } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { metaOf, type HttpLogger } from '../http';
import { BYTEPLUS_BASE_URL, createBytePlusClient } from './client';

const KEY = 'placeholder-key-do-not-leak';
const fx = (name: string) =>
  JSON.parse(
    readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/byteplus/client', name), 'utf8'),
  ) as { response: { status: number; headers?: Record<string, string>; body: object } };

function setup(key: string | null = KEY) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get('https://ark.ap-southeast.bytepluses.com');
  const get = vi.fn<SecretStore['get']>(async () => key);
  const secrets: SecretStore = { get };
  const lines: string[] = [];
  const log: HttpLogger = {
    debug: (o, m) => lines.push(JSON.stringify({ o, m })),
    warn: (o, m) => lines.push(JSON.stringify({ o, m })),
  };
  const client = createBytePlusClient({ secrets, dispatcher: agent, log });
  return { agent, pool, get, client, lines };
}

describe('BytePlus client', () => {
  it('uses the documented base URL', () => {
    expect(BYTEPLUS_BASE_URL).toBe('https://ark.ap-southeast.bytepluses.com/api/v3');
  });

  it('golden GET /models: Bearer header, no body, no key in logs', async () => {
    const { pool, client, lines } = setup();
    const f = fx('list-models-ok.json');
    let headers: Record<string, string> = {};
    let method = '';
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(200, (o) => {
      headers = o.headers as Record<string, string>;
      method = o.method;
      return f.response.body;
    });
    const models = await client.listModels();
    expect(method).toBe('GET');
    expect(headers['authorization']).toBe(`Bearer ${KEY}`);
    expect(models.map((m) => m.id)).toEqual(['dreamina-seedance-2-5-260628', 'placeholder-model-b']);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(KEY);
  });

  it('testKey: 200 -> valid', async () => {
    const { pool, client } = setup();
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(200, fx('list-models-ok.json').response.body);
    expect(await client.testKey()).toBe('valid');
  });

  it('testKey: 401 -> invalid, with the mapped error and no key in logs', async () => {
    const { pool, client, lines } = setup();
    const f = fx('test-key-401.json');
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(f.response.status, f.response.body);
    expect(await client.testKey()).toBe('invalid');
    expect(lines.join('\n')).not.toContain(KEY);
  });

  it('testKey: quota / forbidden / rate limited / unreachable / no key', async () => {
    const a = setup();
    a.pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(403, { error: { code: 'AccountOverdueError', message: 'm' } });
    expect(await a.client.testKey()).toBe('quota');
    const b = setup();
    b.pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(403, { error: { code: 'AccessDenied', message: 'm' } });
    expect(await b.client.testKey()).toBe('forbidden');
    const c = setup();
    c.pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(429, {});
    expect(await c.client.testKey()).toBe('rate_limited');
    const d = setup();
    d.pool.intercept({ path: '/api/v3/models', method: 'GET' }).replyWithError(new errors.ConnectTimeoutError());
    expect(await d.client.testKey()).toBe('unreachable');
    const e = setup(null);
    expect(await e.client.testKey()).toBe('no_key');
  });

  it('testKey(candidate) tests an unsaved key without reading or caching the vault key', async () => {
    const { pool, client, get } = setup();
    let auth = '';
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(200, (o) => {
      auth = (o.headers as Record<string, string>)['authorization'] ?? '';
      return { data: [] };
    });
    expect(await client.testKey('placeholder-candidate')).toBe('valid');
    expect(auth).toBe('Bearer placeholder-candidate');
    expect(get).not.toHaveBeenCalled();
  });

  it('fetches the key once per session and re-reads after clearKeyCache', async () => {
    const { pool, client, get } = setup();
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(200, { data: [] }).times(3);
    await client.listModels();
    await client.listModels();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('byteplus', 'api_key');
    client.clearKeyCache();
    await client.listModels();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('concurrent first requests share one SecretStore.get', async () => {
    const { pool, client, get } = setup();
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(200, { data: [] }).times(3);
    await Promise.all([client.listModels(), client.listModels(), client.listModels()]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('a missing key is not cached: a key saved later is picked up', async () => {
    const { pool, client, get } = setup();
    get.mockResolvedValueOnce(null);
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(200, { data: [] });
    expect(await client.testKey()).toBe('no_key');
    expect(await client.testKey()).toBe('valid');
  });

  it('a real 401 is invalid, not no_key', async () => {
    const { pool, client } = setup();
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(401, { error: { code: 'AuthenticationError', message: 'm' } });
    expect(await client.testKey()).toBe('invalid');
  });

  it('throws auth_invalid before sending when no key is saved', async () => {
    const { client } = setup(null);
    const e = await client.request('GET', '/models').catch((x: unknown) => x);
    expect((e as KineErrorException).kine.code).toBe('auth_invalid');
    expect(metaOf(e)).toEqual({ phase: 'before_send', reason: 'no_key' });
  });

  it('non-2xx throws the mapped error tagged after_send with Retry-After', async () => {
    const { pool, client } = setup();
    const f = fx('errors/429-RateLimitExceeded-retry-after.json');
    pool.intercept({ path: '/api/v3/contents/generations/tasks', method: 'POST' }).reply(f.response.status, f.response.body, {
      headers: f.response.headers ?? {},
    });
    const e = await client.request('POST', '/contents/generations/tasks', { body: { a: 1 } }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine).toMatchObject({ code: 'rate_limited', providerCode: 'RateLimitExceeded' });
    expect(metaOf(e)).toEqual({ phase: 'after_send', status: 429, retryAfterMs: 7000 });
  });

  it('tags transport failures: connect refused before_send, reset after_send', async () => {
    const a = setup();
    a.pool
      .intercept({ path: '/api/v3/models', method: 'GET' })
      .replyWithError(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    const e1 = await a.client.request('GET', '/models').catch((x: unknown) => x);
    expect((e1 as KineErrorException).kine.code).toBe('network_unreachable');
    expect(metaOf(e1)?.phase).toBe('before_send');
    const b = setup();
    b.pool.intercept({ path: '/api/v3/models', method: 'GET' }).replyWithError(new errors.SocketError('closed'));
    const e2 = await b.client.request('GET', '/models').catch((x: unknown) => x);
    expect(metaOf(e2)?.phase).toBe('after_send');
  });

  it('2xx returns status, json and headers', async () => {
    const { pool, client } = setup();
    pool.intercept({ path: '/api/v3/contents/generations/tasks/t1', method: 'GET' }).reply(200, { id: 't1' }, { headers: { 'x-a': 'b' } });
    const r = await client.request('GET', '/contents/generations/tasks/t1');
    expect(r).toMatchObject({ status: 200, json: { id: 't1' }, headers: { 'x-a': 'b' } });
  });

  it('unknown provider codes are logged by code only, never with the key', async () => {
    const { pool, client, lines } = setup();
    pool.intercept({ path: '/api/v3/models', method: 'GET' }).reply(500, { error: { code: 'SomethingNew', message: `echo ${KEY}` } });
    const err = await client.request('GET', '/models').catch((x: unknown) => x);
    expect(JSON.stringify((err as KineErrorException).kine)).not.toContain(KEY);
    const joined = lines.join('\n');
    expect(joined).toContain('SomethingNew');
    expect(joined).not.toContain(KEY);
  });
});
