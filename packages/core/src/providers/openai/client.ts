// OpenAI Images client (05 §1): `Authorization: Bearer <API key>` against https://api.openai.com/v1.
// Sources: https://developers.openai.com/api/reference/resources/models/methods/list (2026-12-01).
import type { Dispatcher } from 'undici';
import { KineErrorException, kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
import type { TestKeyResult } from '../byteplus/client';
import { createHttpClient, metaOf, parseRetryAfter, tagMeta, type HttpLogger } from '../http';
import { mapOpenAiError, OPENAI_PROVIDER } from './errors';

export const OPENAI_BASE_URL = 'https://api.openai.com/v1';
/** 05 §1: 180 s for sync image calls (OpenAI: "complex prompts may take up to 2 minutes"). */
export const OPENAI_SYNC_TIMEOUT_MS = 180_000;

export interface OpenAiRequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface OpenAiResponse {
  status: number;
  json: unknown;
  headers: Record<string, string>;
}

export interface OpenAiClient {
  request(method: string, path: string, opts?: OpenAiRequestOptions): Promise<OpenAiResponse>;
  /** Key check via `GET /models` (05 Key tests; free of charge is UNVERIFIED); `candidateKey` tests an unsaved key. */
  testKey(candidateKey?: string): Promise<TestKeyResult>;
  clearKeyCache(): void;
}

export interface OpenAiClientOptions {
  secrets: SecretStore;
  /** Test builds only (Q-1-26); the module enforces that. */
  baseUrl?: string;
  dispatcher?: Dispatcher;
  log?: HttpLogger;
  now?: () => number;
}

export function createOpenAiClient(opts: OpenAiClientOptions): OpenAiClient {
  const now = opts.now ?? Date.now;
  const http = createHttpClient({
    provider: OPENAI_PROVIDER,
    baseUrl: opts.baseUrl ?? OPENAI_BASE_URL,
    ...(opts.dispatcher ? { dispatcher: opts.dispatcher } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  });
  let keyPromise: Promise<string> | null = null;

  function getKey(): Promise<string> {
    if (keyPromise === null) {
      const p = opts.secrets.get(OPENAI_PROVIDER, 'api_key').then((k) => {
        if (k === null || k.length === 0) {
          throw tagMeta(
            kineError('auth_invalid', 'No OpenAI API key is saved', { scope: 'provider', provider: OPENAI_PROVIDER, at: now() }),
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

  async function send(key: string, method: string, path: string, o: OpenAiRequestOptions): Promise<OpenAiResponse> {
    const res = await http.request({
      method,
      path,
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      ...(o.body !== undefined ? { body: o.body } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
      ...(o.timeoutMs !== undefined ? { timeoutMs: o.timeoutMs } : {}),
    });
    if (res.status >= 200 && res.status < 300) return { status: res.status, json: res.json, headers: res.headers };
    const kine = mapOpenAiError(res.status, res.json, 'after_send', now(), [key]);
    const retryAfterMs = parseRetryAfter(res.headers['retry-after'], now());
    throw tagMeta(new KineErrorException(kine), {
      phase: 'after_send' as const,
      status: res.status,
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    });
  }

  const client: OpenAiClient = {
    async request(method, path, o = {}) {
      return send(await getKey(), method, path, o);
    },
    async testKey(candidateKey) {
      try {
        if (candidateKey !== undefined) await send(candidateKey, 'GET', '/models', {});
        else await client.request('GET', '/models');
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
