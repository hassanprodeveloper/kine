// Kling error mapper (05 §2 "Provider code → ErrorCode" Kling rows; source https://kling.ai/document-api/api/get-started/error-codes.md, 2026-12-01).
import type { ErrorCode, KineError } from '@kine/schema';
import { kineError } from '../../errors';
import { redactSecrets, tagMeta, type HttpPhase } from '../http';

export const KLING_PROVIDER = 'kling';

/** Body `{ code, message, request_id, data }`; `code` 0 = success (05 Key tests). */
export function parseKlingBody(body: unknown): { code?: number; message?: string; requestId?: string } {
  if (typeof body !== 'object' || body === null) return {};
  const b = body as { code?: unknown; message?: unknown; request_id?: unknown };
  const out: { code?: number; message?: string; requestId?: string } = {};
  if (typeof b.code === 'number') out.code = b.code;
  if (typeof b.message === 'string') out.message = b.message;
  if (typeof b.request_id === 'string') out.requestId = b.request_id;
  return out;
}

function codeFor(status: number, code: number | undefined): ErrorCode {
  if (code !== undefined) {
    if (code >= 1000 && code <= 1004) return 'auth_invalid';
    if (code === 1100 || code === 1101 || code === 1102) return 'quota_exhausted';
    if (code === 1103 || code === 1304 || code === 1305) return 'permission_denied';
    if (code === 1200 || code === 1201 || code === 1202) return 'invalid_request';
    if (code === 1203) return 'model_not_enabled';
    if (code === 1300 || code === 1301) return 'content_rejected';
    if (code === 1302 || code === 1303) return 'rate_limited';
    if (code === 5000) return 'provider_error';
    if (code === 5001) return 'provider_overloaded';
    if (code === 5002) return 'timeout';
  }
  if (status === 401) return 'auth_invalid';
  if (status === 429) return 'rate_limited';
  return 'provider_error'; // unknown codes (05 §2); the client logs the provider code
}

const PROVIDER_SCOPE: ReadonlySet<ErrorCode> = new Set(['quota_exhausted', 'auth_invalid', 'permission_denied']);
const CARD_SCOPE: ReadonlySet<ErrorCode> = new Set([
  'model_not_enabled',
  'content_rejected',
  'invalid_request',
  'provider_overloaded',
  'provider_error',
  'timeout',
]);
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['rate_limited', 'provider_overloaded', 'provider_error', 'timeout']);

/** Maps a Kling error response (HTTP error, or HTTP 200 with a non-zero `code`) to a KineError. */
export function mapKlingError(
  status: number,
  body: unknown,
  phase: HttpPhase,
  at: number = Date.now(),
  secrets: readonly string[] = [],
): KineError {
  const raw = parseKlingBody(body);
  const message = raw.message === undefined ? undefined : redactSecrets(raw.message, secrets);
  const code = codeFor(status, raw.code);
  const scope = PROVIDER_SCOPE.has(code) ? 'provider' : CARD_SCOPE.has(code) ? 'card' : undefined;
  const kine = kineError(code, message && message.length > 0 ? message : `Kling request failed (HTTP ${status})`, {
    retryable: RETRYABLE.has(code),
    provider: KLING_PROVIDER,
    ...(scope ? { scope } : {}),
    ...(raw.code !== undefined ? { providerCode: String(raw.code) } : {}),
    ...(message ? { providerMessage: message } : {}),
    at,
  }).kine;
  return tagMeta(kine, { phase, status });
}
