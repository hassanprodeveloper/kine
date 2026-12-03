// Kling new-API client (05 §1): `Authorization: Bearer <API key>`, no legacy AK/SK JWT.
// Base URL and auth: https://kling.ai/document-api/api/get-started/authentication.md (2026-12-01).
import type { Dispatcher } from 'undici';
import { KineErrorException, kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { createHttpClient, metaOf, parseRetryAfter, tagMeta, type HttpLogger } from '../http';
import type { TestKeyResult } from '../byteplus/client';
import { KLING_PROVIDER, mapKlingError } from './errors';

export const KLING_BASE_URL = 'https://api-singapore.klingai.com';

const DAY_MS = 86_400_000;

export interface KlingRequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface KlingResponse {
  status: number;
  json: unknown;
  headers: Record<string, string>;
}

export interface KlingClient {
  request(method: string, path: string, opts?: KlingRequestOptions): Promise<KlingResponse>;
  /** `GET /tasks?task_ids=a,b` (batch status; 05 §1 table). */
  getTasks(ids: string[], signal?: AbortSignal): Promise<KlingResponse>;
  /** Free key check via `GET /account/costs` (05 Key tests); `candidateKey` tests an unsaved key without caching it. */
  testKey(candidateKey?: string): Promise<TestKeyResult>;
  clearKeyCache(): void;
}

export interface KlingClientOptions {
  secrets: SecretStore;
  /** Test builds only (Q-1-26); the module enforces that. */
  baseUrl?: string;
  dispatcher?: Dispatcher;
  log?: HttpLogger;
  now?: () => number;
}

export function createKlingClient(opts: KlingClientOptions): KlingClient {
  const now = opts.now ?? Date.now;
  const http = createHttpClient({
    provider: KLING_PROVIDER,
    baseUrl: opts.baseUrl ?? KLING_BASE_URL,
    ...(opts.dispatcher ? { dispatcher: opts.dispatcher } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  });
  let keyPromise: Promise<string> | null = null;

  function getKey(): Promise<string> {
    if (keyPromise === null) {
      const p = opts.secrets.get(KLING_PROVIDER, 'api_key').then((k) => {
        if (k === null || k.length === 0) {
          throw tagMeta(
            kineError('auth_invalid', 'No Kling API key is saved', { scope: 'provider', provider: KLING_PROVIDER, at: now() }),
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

  async function send(key: string, method: string, path: string, o: KlingRequestOptions): Promise<KlingResponse> {
    const res = await http.request({
      method,
      path,
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      ...(o.body !== undefined ? { body: o.body } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
      ...(o.timeoutMs !== undefined ? { timeoutMs: o.timeoutMs } : {}),
    });
    // HTTP 200 with `code` 0 is success; a 2xx with another code is an error (error-codes table, 2026-12-01).
    const bodyCode = (res.json as { code?: unknown } | undefined)?.code;
    const ok = res.status >= 200 && res.status < 300 && (typeof bodyCode !== 'number' || bodyCode === 0);
    if (ok) return { status: res.status, json: res.json, headers: res.headers };
    const kine = mapKlingError(res.status, res.json, 'after_send', now(), [key]);
    const retryAfterMs = parseRetryAfter(res.headers['retry-after'], now());
    if (kine.code === 'provider_error') {
      opts.log?.warn({ provider: KLING_PROVIDER, status: res.status, providerCode: kine.providerCode }, 'unmapped Kling error code');
    }
    throw tagMeta(new KineErrorException(kine), {
      phase: 'after_send' as const,
      status: res.status,
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    });
  }

  const costsPath = () => `/account/costs?start_time=${now() - DAY_MS}&end_time=${now()}`;

  const client: KlingClient = {
    async request(method, path, o = {}) {
      return send(await getKey(), method, path, o);
    },
    getTasks(ids, signal) {
      return client.request('GET', `/tasks?task_ids=${ids.map(encodeURIComponent).join(',')}`, signal ? { signal } : {});
    },
    async testKey(candidateKey) {
      try {
        if (candidateKey !== undefined) await send(candidateKey, 'GET', costsPath(), {});
        else await client.request('GET', costsPath());
        return 'valid';
      } catch (e) {
        if (!(e instanceof KineErrorException)) throw e;
        if (e.kine.code === 'auth_invalid') return metaOf(e)?.reason === 'no_key' ? 'no_key' : 'invalid';
        if (e.kine.code === 'quota_exhausted') return 'quota';
        if (e.kine.code === 'permission_denied') return 'forbidden';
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
