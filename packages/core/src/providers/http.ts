// Provider-neutral HTTP layer over undici (05 §1 client rules, Q-1-15).
import { Agent, request as undiciRequest, type Dispatcher } from 'undici';
import { kineError, type KineErrorException } from '../errors';

/** 05 §1: `before_send` = DNS/connect/TLS failure; `after_send` = anything after the socket connected (07 unknown submits). */
export type HttpPhase = 'before_send' | 'after_send';

export const CONNECT_TIMEOUT_MS = 10_000;
/** 05 §1: read 30 s for async-task submit and status; 180 s for sync image calls (callers pass `timeoutMs`). */
export const READ_TIMEOUT_MS = 30_000;

export interface HttpLogger {
  debug(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
}

export interface ErrorMeta {
  phase: HttpPhase;
  /** HTTP status when a response was received. */
  status?: number;
  /** Parsed `Retry-After` in ms (07 §7). */
  retryAfterMs?: number;
  /** Set when the failure happened before any request was built, e.g. no key saved. */
  reason?: 'no_key';
}

const metas = new WeakMap<object, ErrorMeta>();

/** KineError has no phase field; the tracker reads it from here. Accepts a KineError or its exception. */
export function tagMeta<T extends object>(target: T, meta: ErrorMeta): T {
  metas.set(target, meta);
  return target;
}
export function metaOf(e: unknown): ErrorMeta | undefined {
  return typeof e === 'object' && e !== null ? metas.get(e) : undefined;
}

/** `Retry-After`: delta-seconds or HTTP-date (RFC 9110 §10.2.3). */
export function parseRetryAfter(value: string | undefined, nowMs: number): number | undefined {
  if (value === undefined) return undefined;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isNaN(at) ? undefined : Math.max(0, at - nowMs);
}

/** Replaces every known secret and any bearer token in `text` (12 §logging). */
export function redactSecrets(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s.length > 0) out = out.split(s).join('<REDACTED>');
  return out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1<REDACTED>');
}

export interface HttpRequest {
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  /** Overrides headers/body timeouts (default 30 s). */
  timeoutMs?: number;
}

export interface HttpResponse {
  status: number;
  /** Lower-cased header names; multi-value headers joined with ", ". */
  headers: Record<string, string>;
  /** Parsed JSON, or `undefined` when the body is empty or not JSON. */
  json: unknown;
  text: string;
}

export interface HttpClient {
  request(req: HttpRequest): Promise<HttpResponse>;
}

export interface HttpClientOptions {
  provider: string;
  baseUrl: string;
  dispatcher?: Dispatcher;
  connectTimeoutMs?: number;
  log?: HttpLogger;
}

const NOT_SENT_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED']);

function codeOf(e: unknown): string | undefined {
  if (typeof e !== 'object' || e === null) return undefined;
  const o = e as { code?: unknown; cause?: unknown };
  if (typeof o.code === 'string') return o.code;
  return o.cause !== undefined ? codeOf(o.cause) : undefined;
}

/** Q-1-15 ruling: not sent = connect timeout, DNS/refused before connect; everything else is maybe sent. */
export function classifyTransportError(e: unknown): { phase: HttpPhase; timeout: boolean; code?: string } {
  const code = codeOf(e);
  const base = code === undefined ? {} : { code };
  if (code === 'UND_ERR_CONNECT_TIMEOUT') return { phase: 'before_send', timeout: true, ...base };
  if (code !== undefined && NOT_SENT_CODES.has(code)) return { phase: 'before_send', timeout: false, ...base };
  const timeout = code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT';
  return { phase: 'after_send', timeout, ...base };
}

export function createHttpClient(opts: HttpClientOptions): HttpClient {
  const base = new URL(opts.baseUrl);
  const basePath = base.pathname.replace(/\/$/, '');
  const dispatcher: Dispatcher =
    opts.dispatcher ?? new Agent({ connect: { timeout: opts.connectTimeoutMs ?? CONNECT_TIMEOUT_MS } });

  return {
    async request(req) {
      const url = `${base.origin}${basePath}${req.path}`;
      const timeout = req.timeoutMs ?? READ_TIMEOUT_MS;
      const hasBody = req.body !== undefined;
      const headers: Record<string, string> = { ...req.headers };
      if (hasBody) headers['content-type'] = 'application/json';
      let res: Dispatcher.ResponseData;
      let text: string;
      try {
        res = await undiciRequest(url, {
          method: req.method as Dispatcher.HttpMethod,
          headers,
          ...(hasBody ? { body: JSON.stringify(req.body) } : {}),
          ...(req.signal ? { signal: req.signal } : {}),
          dispatcher,
          headersTimeout: timeout,
          bodyTimeout: timeout,
        });
        text = await res.body.text();
      } catch (e) {
        if (req.signal?.aborted) throw e; // caller-initiated; not a transport failure
        throw transportError(e, opts, req);
      }
      const responseHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.headers)) {
        if (v !== undefined) responseHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
      }
      let json: unknown;
      try {
        json = text.length > 0 ? JSON.parse(text) : undefined;
      } catch {
        json = undefined;
      }
      opts.log?.debug(
        { provider: opts.provider, method: req.method, path: req.path, status: res.statusCode },
        'http response',
      );
      return { status: res.statusCode, headers: responseHeaders, json, text };
    },
  };
}

function transportError(e: unknown, opts: HttpClientOptions, req: HttpRequest): KineErrorException {
  const c = classifyTransportError(e);
  const err = c.timeout
    ? kineError('timeout', `${opts.provider} request timed out`, { retryable: true, scope: 'card', provider: opts.provider })
    : kineError('network_unreachable', `${opts.provider} is unreachable`, {
        retryable: true,
        scope: 'provider',
        provider: opts.provider,
      });
  opts.log?.warn(
    { provider: opts.provider, method: req.method, path: req.path, phase: c.phase, code: c.code },
    'http transport error',
  );
  return tagMeta(err, { phase: c.phase });
}
