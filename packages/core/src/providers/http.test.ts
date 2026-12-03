import { MockAgent, errors, type Dispatcher } from 'undici';
import { describe, expect, it, vi } from 'vitest';
import { KineErrorException } from '../errors';
import {
  CONNECT_TIMEOUT_MS,
  READ_TIMEOUT_MS,
  classifyTransportError,
  createHttpClient,
  metaOf,
  parseRetryAfter,
  redactSecrets,
} from './http';

function setup() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get('https://example.test');
  const http = createHttpClient({ provider: 'p', baseUrl: 'https://example.test/api/v3', dispatcher: agent });
  return { agent, pool, http };
}

const agentOptions = vi.hoisted(() => [] as unknown[]);
vi.mock('undici', async (orig) => {
  const m = await orig<typeof import('undici')>();
  return {
    ...m,
    Agent: vi.fn(function (this: unknown, o: ConstructorParameters<typeof m.Agent>[0]) {
      agentOptions.push(o);
      return new m.Agent(o);
    }),
  };
});

describe('classifyTransportError (Q-1-15)', () => {
  it('not sent: connect timeout, DNS, refused', () => {
    expect(classifyTransportError(new errors.ConnectTimeoutError()).phase).toBe('before_send');
    for (const code of ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED']) {
      expect(classifyTransportError(Object.assign(new Error('x'), { code })).phase).toBe('before_send');
    }
  });
  it('maybe sent: everything else, including wrapped causes', () => {
    expect(classifyTransportError(new errors.SocketError('x')).phase).toBe('after_send');
    expect(classifyTransportError(new errors.HeadersTimeoutError()).phase).toBe('after_send');
    expect(classifyTransportError(Object.assign(new Error('x'), { code: 'ECONNRESET' })).phase).toBe('after_send');
    expect(classifyTransportError(new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } })).phase).toBe('before_send');
  });
  it('flags timeouts', () => {
    expect(classifyTransportError(new errors.HeadersTimeoutError()).timeout).toBe(true);
    expect(classifyTransportError(new errors.BodyTimeoutError()).timeout).toBe(true);
    expect(classifyTransportError(new errors.SocketError('x')).timeout).toBe(false);
  });
});

describe('helpers', () => {
  it('parses Retry-After seconds and dates', () => {
    expect(parseRetryAfter('7', 0)).toBe(7000);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4000)).toBe(6000);
    expect(parseRetryAfter('soon', 0)).toBeUndefined();
    expect(parseRetryAfter(undefined, 0)).toBeUndefined();
  });
  it('redacts secrets and bearer tokens', () => {
    const out = redactSecrets('key=placeholder-key-123 Authorization: Bearer abc.def', ['placeholder-key-123']);
    expect(out).not.toContain('placeholder-key-123');
    expect(out).not.toContain('abc.def');
  });
});

describe('createHttpClient', () => {
  it('sends JSON, joins the base path, returns lower-cased headers and parsed json', async () => {
    const { pool, http } = setup();
    let seen: { path: string; headers: unknown; body: unknown } | undefined;
    pool
      .intercept({ path: '/api/v3/things', method: 'POST' })
      .reply(200, (o) => {
        seen = { path: o.path, headers: o.headers, body: o.body };
        return { ok: true };
      }, { headers: { 'X-Thing': 'a' } });
    const res = await http.request({ method: 'POST', path: '/things', headers: { authorization: 'Bearer k' }, body: { a: 1 } });
    expect(res).toMatchObject({ status: 200, json: { ok: true }, headers: { 'x-thing': 'a' } });
    expect(seen?.body).toBe('{"a":1}');
    expect(JSON.stringify(seen?.headers)).toContain('application/json');
  });

  it('json is undefined for a non-JSON body', async () => {
    const { pool, http } = setup();
    pool.intercept({ path: '/api/v3/x', method: 'GET' }).reply(502, 'bad gateway');
    const res = await http.request({ method: 'GET', path: '/x' });
    expect(res.json).toBeUndefined();
    expect(res.text).toBe('bad gateway');
  });

  it('tags a connect failure before_send', async () => {
    const { pool, http } = setup();
    pool.intercept({ path: '/api/v3/x', method: 'GET' }).replyWithError(new errors.ConnectTimeoutError());
    const e = await http.request({ method: 'GET', path: '/x' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine.code).toBe('timeout');
    expect(metaOf(e)).toEqual({ phase: 'before_send' });
  });

  it('tags a reset after connect as after_send / network_unreachable', async () => {
    const { pool, http } = setup();
    pool.intercept({ path: '/api/v3/x', method: 'GET' }).replyWithError(new errors.SocketError('other side closed'));
    const e = await http.request({ method: 'GET', path: '/x' }).catch((x: unknown) => x);
    expect((e as KineErrorException).kine.code).toBe('network_unreachable');
    expect(metaOf(e)?.phase).toBe('after_send');
  });

  it('maps a headers timeout to timeout / after_send', async () => {
    const { pool, http } = setup();
    pool.intercept({ path: '/api/v3/x', method: 'GET' }).replyWithError(new errors.HeadersTimeoutError());
    const e = await http.request({ method: 'GET', path: '/x' }).catch((x: unknown) => x);
    expect((e as KineErrorException).kine.code).toBe('timeout');
    expect(metaOf(e)?.phase).toBe('after_send');
  });

  it('rethrows a caller abort untouched', async () => {
    const { pool, http } = setup();
    pool.intercept({ path: '/api/v3/x', method: 'GET' }).reply(200, {}).delay(50);
    const ac = new AbortController();
    const p = http.request({ method: 'GET', path: '/x', signal: ac.signal });
    ac.abort();
    const e = await p.catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(KineErrorException);
  });

  it('timeout errors are card-scoped, network_unreachable provider-scoped (05 §2)', async () => {
    const a = setup();
    a.pool.intercept({ path: '/api/v3/x', method: 'GET' }).replyWithError(new errors.HeadersTimeoutError());
    const t = await a.http.request({ method: 'GET', path: '/x' }).catch((x: unknown) => x);
    expect((t as KineErrorException).kine).toMatchObject({ code: 'timeout', scope: 'card' });
    const b = setup();
    b.pool.intercept({ path: '/api/v3/x', method: 'GET' }).replyWithError(new errors.SocketError('x'));
    const n = await b.http.request({ method: 'GET', path: '/x' }).catch((x: unknown) => x);
    expect((n as KineErrorException).kine).toMatchObject({ code: 'network_unreachable', scope: 'provider' });
  });
});

describe('timeouts (05 §1)', () => {
  function capture() {
    const agent = new MockAgent();
    agent.disableNetConnect();
    agent.get('https://example.test').intercept({ path: '/api/v3/x', method: 'GET' }).reply(200, {}).times(2);
    const seen: Array<{ headersTimeout?: number; bodyTimeout?: number }> = [];
    const orig = agent.dispatch.bind(agent);
    agent.dispatch = ((o: Dispatcher.DispatchOptions, h: Dispatcher.DispatchHandler) => {
      seen.push(o as { headersTimeout?: number; bodyTimeout?: number });
      return orig(o, h);
    }) as typeof agent.dispatch;
    return { agent, seen };
  }

  it('defaults to 30 s read timeouts and honors a timeoutMs override', async () => {
    const { agent, seen } = capture();
    const http = createHttpClient({ provider: 'p', baseUrl: 'https://example.test/api/v3', dispatcher: agent });
    await http.request({ method: 'GET', path: '/x' });
    await http.request({ method: 'GET', path: '/x', timeoutMs: 180_000 });
    expect(READ_TIMEOUT_MS).toBe(30_000);
    expect(seen[0]).toMatchObject({ headersTimeout: 30_000, bodyTimeout: 30_000 });
    expect(seen[1]).toMatchObject({ headersTimeout: 180_000, bodyTimeout: 180_000 });
  });

  it('builds its default Agent with a 10 s connect timeout, overridable', () => {
    agentOptions.length = 0;
    createHttpClient({ provider: 'p', baseUrl: 'https://example.test' });
    createHttpClient({ provider: 'p', baseUrl: 'https://example.test', connectTimeoutMs: 2000 });
    expect(CONNECT_TIMEOUT_MS).toBe(10_000);
    expect(agentOptions).toEqual([{ connect: { timeout: 10_000 } }, { connect: { timeout: 2000 } }]);
  });
});
