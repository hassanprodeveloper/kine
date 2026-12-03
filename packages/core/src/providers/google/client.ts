// Google Gemini client (05 §1): `x-goog-api-key: <key>` against https://generativelanguage.googleapis.com/v1beta.
// Source: https://aistudio.google.com/api-reference/models (2026-12-01).
import type { Dispatcher } from 'undici';
import { KineErrorException, kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
import type { TestKeyResult } from '../byteplus/client';
import { createHttpClient, metaOf, parseRetryAfter, tagMeta, type HttpLogger } from '../http';
import { mapGeminiError, GOOGLE_PROVIDER } from './errors';

export const GOOGLE_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
/** 05 §1: 180 s for sync image calls. */
export const GOOGLE_SYNC_TIMEOUT_MS = 180_000;

export interface GeminiRequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface GeminiResponse {
  status: number;
  json: unknown;
  headers: Record<string, string>;
}

export interface GeminiClient {
  request(method: string, path: string, opts?: GeminiRequestOptions): Promise<GeminiResponse>;
  /** Key check via `GET /models` (05 Key tests; free of charge is UNVERIFIED); `candidateKey` tests an unsaved key. */
  testKey(candidateKey?: string): Promise<TestKeyResult>;
  clearKeyCache(): void;
}

export interface GeminiClientOptions {
  secrets: SecretStore;
  /** Test builds only (Q-1-26); the module enforces that. */
  baseUrl?: string;
  dispatcher?: Dispatcher;
  log?: HttpLogger;
  now?: () => number;
}

export function createGeminiClient(opts: GeminiClientOptions): GeminiClient {
  const now = opts.now ?? Date.now;
  const http = createHttpClient({
    provider: GOOGLE_PROVIDER,
    baseUrl: opts.baseUrl ?? GOOGLE_BASE_URL,
    ...(opts.dispatcher ? { dispatcher: opts.dispatcher } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  });
  let keyPromise: Promise<string> | null = null;

  function getKey(): Promise<string> {
    if (keyPromise === null) {
      const p = opts.secrets.get(GOOGLE_PROVIDER, 'api_key').then((k) => {
        if (k === null || k.length === 0) {
          throw tagMeta(
            kineError('auth_invalid', 'No Google Gemini API key is saved', { scope: 'provider', provider: GOOGLE_PROVIDER, at: now() }),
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

  async function send(key: string, method: string, path: string, o: GeminiRequestOptions): Promise<GeminiResponse> {
    const res = await http.request({
      method,
      path,
      headers: { 'x-goog-api-key': key, accept: 'application/json' },
      ...(o.body !== undefined ? { body: o.body } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
      ...(o.timeoutMs !== undefined ? { timeoutMs: o.timeoutMs } : {}),
    });
    if (res.status >= 200 && res.status < 300) return { status: res.status, json: res.json, headers: res.headers };
    const kine = mapGeminiError(res.status, res.json, 'after_send', now(), [key]);
    const retryAfterMs = parseRetryAfter(res.headers['retry-after'], now());
    throw tagMeta(new KineErrorException(kine), {
      phase: 'after_send' as const,
      status: res.status,
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    });
  }

  const client: GeminiClient = {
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
        // Invalid key: status UNVERIFIED (05 Key tests: contract test expects 400 or 403), so both mean invalid here.
        const status = metaOf(e)?.status;
        if (status === 400 || status === 403) return 'invalid';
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
