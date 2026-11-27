// BytePlus ModelArk data-plane client (05 §1). One instance per engine; key cached in memory.
import type { Dispatcher } from 'undici';
import { KineErrorException, kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
import {
  createHttpClient,
  metaOf,
  parseRetryAfter,
  tagMeta,
  type HttpLogger,
} from '../http';
import { BYTEPLUS_PROVIDER, mapBytePlusError } from './errors';

export const BYTEPLUS_BASE_URL = 'https://ark.ap-southeast.bytepluses.com/api/v3';

export type TestKeyResult = 'valid' | 'invalid' | 'quota' | 'forbidden' | 'rate_limited' | 'unreachable' | 'no_key';

export interface BytePlusRequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface BytePlusResponse {
  status: number;
  json: unknown;
  headers: Record<string, string>;
}

export interface BytePlusModelItem {
  id: string;
  [k: string]: unknown;
}

export interface BytePlusClient {
  request(method: string, path: string, opts?: BytePlusRequestOptions): Promise<BytePlusResponse>;
  /** `GET /models`. Item shape is docs-only, UNVERIFIED (PRE-RELEASE-S1). */
  listModels(): Promise<BytePlusModelItem[]>;
  /** Free key check via `GET /models`; pass `candidateKey` to test an unsaved key without caching it. */
  testKey(candidateKey?: string): Promise<TestKeyResult>;
  /** Drops the cached key (call after the user saves a new one). */
  clearKeyCache(): void;
}

export interface BytePlusClientOptions {
  secrets: SecretStore;
  /** Test builds only (Q-1-26); the module enforces that. */
  baseUrl?: string;
  dispatcher?: Dispatcher;
  log?: HttpLogger;
  now?: () => number;
}

export function createBytePlusClient(opts: BytePlusClientOptions): BytePlusClient {
  const now = opts.now ?? Date.now;
  const http = createHttpClient({
    provider: BYTEPLUS_PROVIDER,
    baseUrl: opts.baseUrl ?? BYTEPLUS_BASE_URL,
    ...(opts.dispatcher ? { dispatcher: opts.dispatcher } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  });
  // Cache the promise so concurrent first requests share one SecretStore.get.
  let keyPromise: Promise<string> | null = null;

  function getKey(): Promise<string> {
    if (keyPromise === null) {
      const p = opts.secrets.get(BYTEPLUS_PROVIDER, 'api_key').then((k) => {
        if (k === null || k.length === 0) {
          throw tagMeta(
            kineError('auth_invalid', 'No BytePlus API key is saved', { scope: 'provider', provider: BYTEPLUS_PROVIDER, at: now() }),
            { phase: 'before_send', reason: 'no_key' },
          );
        }
        return k;
      });
      keyPromise = p;
      // A failed or empty lookup must not stick: the user may save a key next.
      p.catch(() => {
        if (keyPromise === p) keyPromise = null;
      });
    }
    return keyPromise;
  }

  async function send(
    key: string,
    method: string,
    path: string,
    o: BytePlusRequestOptions,
  ): Promise<BytePlusResponse> {
    const res = await http.request({
      method,
      path,
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      ...(o.body !== undefined ? { body: o.body } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
      ...(o.timeoutMs !== undefined ? { timeoutMs: o.timeoutMs } : {}),
    });
    if (res.status >= 200 && res.status < 300) {
      return { status: res.status, json: res.json, headers: res.headers };
    }
    const kine = mapBytePlusError(res.status, res.json, 'after_send', now(), [key]);
    const retryAfterMs = parseRetryAfter(res.headers['retry-after'], now());
    const meta = { phase: 'after_send' as const, status: res.status, ...(retryAfterMs !== undefined ? { retryAfterMs } : {}) };
    if (kine.code === 'provider_error') {
      // unknown code: log the (already redacted) provider code for triage (05 §2)
      opts.log?.warn(
        { provider: BYTEPLUS_PROVIDER, status: res.status, providerCode: kine.providerCode },
        'unmapped BytePlus error code',
      );
    }
    throw tagMeta(new KineErrorException(kine), meta);
  }

  const client: BytePlusClient = {
    async request(method, path, o = {}) {
      return send(await getKey(), method, path, o);
    },
    async listModels() {
      const res = await client.request('GET', '/models');
      const data = (res.json as { data?: unknown } | undefined)?.data;
      if (!Array.isArray(data)) return [];
      return data.filter((m): m is BytePlusModelItem => typeof m === 'object' && m !== null && typeof (m as { id?: unknown }).id === 'string');
    },
    async testKey(candidateKey) {
      try {
        if (candidateKey !== undefined) {
          await send(candidateKey, 'GET', '/models', {});
        } else {
          await client.request('GET', '/models');
        }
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
