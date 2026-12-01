// MiniMax V2 video client (05 §1): `Authorization: Bearer <API key>`, no GroupId, base https://api.minimax.io
// (https://platform.minimax.io/docs/api-reference/video-generation-v2-create, 2026-12-01).
import type { Dispatcher } from 'undici';
import { KineErrorException, kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { createHttpClient, metaOf, parseRetryAfter, tagMeta, type HttpLogger } from '../http';
import type { TestKeyResult } from '../byteplus/client';
import { MINIMAX_PROVIDER, mapMinimaxError } from './errors';

export const MINIMAX_BASE_URL = 'https://api.minimax.io';
/** Key-test call (05 Key tests; owner decision 2026-12-01). UNVERIFIED as free; the fixture records the shapes. */
export const MINIMAX_KEY_TEST_PATH = '/v2/query/video_generation?page_size=1';

export interface MinimaxRequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface MinimaxResponse {
  status: number;
  json: unknown;
  headers: Record<string, string>;
}

export interface MinimaxClient {
  request(method: string, path: string, opts?: MinimaxRequestOptions): Promise<MinimaxResponse>;
  /** `GET /v2/query/video_generation/{task_id}` (05 §1 table). */
  getTask(taskId: string, signal?: AbortSignal): Promise<MinimaxResponse>;
  /** Key check via the list call; `candidateKey` tests an unsaved key without caching it. */
  testKey(candidateKey?: string): Promise<TestKeyResult>;
  clearKeyCache(): void;
}

export interface MinimaxClientOptions {
  secrets: SecretStore;
  /** Test builds only (Q-1-26); the module enforces that. */
  baseUrl?: string;
  dispatcher?: Dispatcher;
  log?: HttpLogger;
  now?: () => number;
}

export function createMinimaxClient(opts: MinimaxClientOptions): MinimaxClient {
  const now = opts.now ?? Date.now;
  const http = createHttpClient({
    provider: MINIMAX_PROVIDER,
    baseUrl: opts.baseUrl ?? MINIMAX_BASE_URL,
    ...(opts.dispatcher ? { dispatcher: opts.dispatcher } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  });
  let keyPromise: Promise<string> | null = null;

  function getKey(): Promise<string> {
    if (keyPromise === null) {
      const p = opts.secrets.get(MINIMAX_PROVIDER, 'api_key').then((k) => {
        if (k === null || k.length === 0) {
          throw tagMeta(
            kineError('auth_invalid', 'No MiniMax API key is saved', { scope: 'provider', provider: MINIMAX_PROVIDER, at: now() }),
            { phase: 'before_send', reason: 'no_key' },
          );
        }
        return k;
      });
      keyPromise = p;
      p.catch(() => {
        if (keyPromise === p) keyPromise = null;
      });
    }
    return keyPromise;
  }

  async function send(key: string, method: string, path: string, o: MinimaxRequestOptions): Promise<MinimaxResponse> {
    const res = await http.request({
      method,
      path,
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      ...(o.body !== undefined ? { body: o.body } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
      ...(o.timeoutMs !== undefined ? { timeoutMs: o.timeoutMs } : {}),
    });
    if (res.status >= 200 && res.status < 300) return { status: res.status, json: res.json, headers: res.headers };
    const kine = mapMinimaxError(res.status, res.json, 'after_send', now(), [key]);
    const retryAfterMs = parseRetryAfter(res.headers['retry-after'], now());
    if (kine.code === 'provider_error') {
      opts.log?.warn({ provider: MINIMAX_PROVIDER, status: res.status, providerCode: kine.providerCode }, 'unmapped MiniMax error code');
    }
    throw tagMeta(new KineErrorException(kine), {
      phase: 'after_send' as const,
      status: res.status,
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    });
  }

  const client: MinimaxClient = {
    async request(method, path, o = {}) {
      return send(await getKey(), method, path, o);
    },
    getTask(taskId, signal) {
      return client.request('GET', `/v2/query/video_generation/${encodeURIComponent(taskId)}`, signal ? { signal } : {});
    },
    async testKey(candidateKey) {
      try {
        if (candidateKey !== undefined) await send(candidateKey, 'GET', MINIMAX_KEY_TEST_PATH, {});
        else await client.request('GET', MINIMAX_KEY_TEST_PATH);
        return 'valid';
      } catch (e) {
        if (!(e instanceof KineErrorException)) throw e;
        if (e.kine.code === 'auth_invalid') return metaOf(e)?.reason === 'no_key' ? 'no_key' : 'invalid';
        if (e.kine.code === 'quota_exhausted') return 'quota';
        if (e.kine.code === 'rate_limited') return 'rate_limited';
        if (e.kine.code === 'network_unreachable' || e.kine.code === 'timeout') return 'unreachable';
        throw e;
      }
    },
    clearKeyCache() {
      keyPromise = null;
    },
  };
  return client;
}
