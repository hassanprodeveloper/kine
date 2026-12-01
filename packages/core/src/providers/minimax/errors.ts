// MiniMax error mapper (05 §2 "Provider code → ErrorCode" MiniMax rows; sources
// https://platform.minimax.io/docs/api-reference/video-generation-v2-create and .../errorcode, 2026-12-01).
// Body shape `{ error: { type, code?, message } }` is read leniently: the spec names `error.type` and the internal code, not the envelope (A-58).
import type { ErrorCode, KineError } from '@kine/schema';
import { kineError } from '../../errors';
import { redactSecrets, tagMeta, type HttpPhase } from '../http';

export const MINIMAX_PROVIDER = 'minimax';

export function parseMinimaxBody(body: unknown): { type?: string; code?: number; message?: string } {
  const e = (body as { error?: unknown } | null | undefined)?.error;
  if (typeof e !== 'object' || e === null) return {};
  const b = e as { type?: unknown; code?: unknown; message?: unknown };
  const out: { type?: string; code?: number; message?: string } = {};
  if (typeof b.type === 'string') out.type = b.type;
  const n = typeof b.code === 'string' ? Number(b.code) : b.code;
  if (typeof n === 'number' && Number.isFinite(n)) out.code = n;
  if (typeof b.message === 'string') out.message = b.message;
  return out;
}

const BY_CODE: Readonly<Record<number, ErrorCode>> = {
  1004: 'auth_invalid',
  2049: 'auth_invalid',
  1008: 'quota_exhausted',
  1026: 'content_rejected',
  1027: 'content_rejected',
  1002: 'rate_limited',
  1045: 'rate_limited',
  2013: 'invalid_request',
  2069: 'model_not_enabled',
  2022: 'model_not_enabled',
  2064: 'provider_overloaded',
  2066: 'timeout',
};
const BY_TYPE: Readonly<Record<string, ErrorCode>> = {
  authorized_error: 'auth_invalid',
  insufficient_balance_error: 'quota_exhausted',
  unprocessable_entity_error: 'content_rejected',
  rate_limit_error: 'rate_limited',
  bad_request_error: 'invalid_request',
  overloaded_error: 'provider_overloaded',
  server_error: 'provider_error',
};

function codeFor(status: number, type: string | undefined, code: number | undefined): ErrorCode {
  if (code !== undefined && BY_CODE[code]) return BY_CODE[code]!;
  if (type !== undefined && BY_TYPE[type]) return BY_TYPE[type]!;
  if (status === 401) return 'auth_invalid';
  if (status === 402) return 'quota_exhausted';
  if (status === 422) return 'content_rejected';
  if (status === 429) return 'rate_limited';
  if (status === 400) return 'invalid_request';
  if (status === 529) return 'provider_overloaded';
  return 'provider_error'; // unknown codes (05 §2); the client logs the provider code
}

const PROVIDER_SCOPE: ReadonlySet<ErrorCode> = new Set(['quota_exhausted', 'auth_invalid']);
const CARD_SCOPE: ReadonlySet<ErrorCode> = new Set([
  'model_not_enabled',
  'content_rejected',
  'invalid_request',
  'provider_overloaded',
  'provider_error',
  'timeout',
]);
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['rate_limited', 'provider_overloaded', 'provider_error', 'timeout']);

export function mapMinimaxError(
  status: number,
  body: unknown,
  phase: HttpPhase,
  at: number = Date.now(),
  secrets: readonly string[] = [],
): KineError {
  const raw = parseMinimaxBody(body);
  const message = raw.message === undefined ? undefined : redactSecrets(raw.message, secrets);
  const code = codeFor(status, raw.type, raw.code);
  const scope = PROVIDER_SCOPE.has(code) ? 'provider' : CARD_SCOPE.has(code) ? 'card' : undefined;
  const providerCode = raw.code !== undefined ? String(raw.code) : raw.type;
  const kine = kineError(code, message && message.length > 0 ? message : `MiniMax request failed (HTTP ${status})`, {
    retryable: RETRYABLE.has(code),
    provider: MINIMAX_PROVIDER,
    ...(scope ? { scope } : {}),
    ...(providerCode !== undefined ? { providerCode } : {}),
    ...(message ? { providerMessage: message } : {}),
    at,
  }).kine;
  return tagMeta(kine, { phase, status });
}
