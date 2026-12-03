// BytePlus error mapper (05 §2 "Provider code → ErrorCode", 09, Q-1-52).
import type { ErrorCode, KineError } from '@kine/schema';
import { kineError } from '../../errors';
import { redactSecrets, tagMeta, type HttpPhase } from '../http';

export const BYTEPLUS_PROVIDER = 'byteplus';

/** Q-1-52: QuotaExceeded messages matching these are a busy/queue cap, not account quota. */
const BUSY_MARKERS = [/queued state/i, /exceeded the quota/i, /service is busy/i];

/** Error body `{ error: { code, message }, request_id }` (Q-1-52). */
export function parseBytePlusBody(body: unknown): { code?: string; message?: string; requestId?: string } {
  if (typeof body !== 'object' || body === null) return {};
  const b = body as { error?: unknown; request_id?: unknown };
  const out: { code?: string; message?: string; requestId?: string } = {};
  if (typeof b.request_id === 'string') out.requestId = b.request_id;
  if (typeof b.error === 'object' && b.error !== null) {
    const e = b.error as { code?: unknown; message?: unknown };
    if (typeof e.code === 'string' && e.code.length > 0) out.code = e.code;
    if (typeof e.message === 'string') out.message = e.message.replace(/\s*Request id:\s*\S+\s*$/i, '').trim();
  }
  return out;
}

function codeFor(status: number, code: string | undefined, message: string): ErrorCode {
  if (code !== undefined) {
    if (code === 'AuthenticationError' || code === 'InvalidAccountStatus') return 'auth_invalid';
    if (code === 'AccountOverdueError' || code === 'OperationDenied.ServiceOverdue') return 'quota_exhausted';
    if (code === 'OperationDenied.ServiceNotOpen' || code === 'AccessDenied') return 'permission_denied';
    if (code === 'ModelNotOpen' || code === 'InvalidEndpointOrModel.NotFound') return 'model_not_enabled';
    if (/RateLimitExceeded/.test(code) || code === 'RequestBurstTooFast') return 'rate_limited';
    if (code === 'ServerOverloaded') return 'provider_overloaded';
    if (code === 'SetLimitExceeded') return 'quota_exhausted';
    if (code === 'QuotaExceeded') return BUSY_MARKERS.some((m) => m.test(message)) ? 'rate_limited' : 'quota_exhausted';
    if (/^Input.*SensitiveContentDetected\.PrivacyInformation$/.test(code)) return 'real_person_detected';
    if (/SensitiveContentDetected/.test(code)) return 'content_rejected';
    if (code === 'InvalidImageURL' || code === 'InvalidParameter' || code.startsWith('InvalidParameter.')) {
      return 'invalid_request';
    }
  }
  if (code === undefined && status === 429) return 'rate_limited'; // Q-1-52: 429 without a code = RateLimitReached
  return 'provider_error'; // unknown codes (05 §2); logged with the provider code by the client
}

const PROVIDER_SCOPE: ReadonlySet<ErrorCode> = new Set(['quota_exhausted', 'auth_invalid', 'permission_denied']);
const CARD_SCOPE: ReadonlySet<ErrorCode> = new Set([
  'model_not_enabled',
  'content_rejected',
  'real_person_detected',
  'invalid_request',
  'provider_overloaded',
  'provider_error',
]);
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['rate_limited', 'provider_overloaded', 'provider_error']);

/** Maps a BytePlus HTTP error response to a KineError. `phase` is retrievable via `metaOf` from http.ts. */
export function mapBytePlusError(
  status: number,
  body: unknown,
  phase: HttpPhase,
  at: number = Date.now(),
  secrets: readonly string[] = [],
): KineError {
  const raw = parseBytePlusBody(body);
  // Provider text must never carry a key into events or logs; applies to poll bodies too.
  const clean = (v: string | undefined) => (v === undefined ? undefined : redactSecrets(v, secrets));
  const parsed = { ...raw, code: clean(raw.code), message: clean(raw.message) };
  const code = codeFor(status, parsed.code, parsed.message ?? '');
  const message = parsed.message && parsed.message.length > 0 ? parsed.message : `BytePlus request failed (HTTP ${status})`;
  const scope = PROVIDER_SCOPE.has(code) ? 'provider' : CARD_SCOPE.has(code) ? 'card' : undefined;
  const kine = kineError(code, message, {
    retryable: RETRYABLE.has(code),
    provider: BYTEPLUS_PROVIDER,
    ...(scope ? { scope } : {}),
    ...(parsed.code ? { providerCode: parsed.code } : {}),
    ...(parsed.message ? { providerMessage: parsed.message } : {}),
    at,
  }).kine;
  return tagMeta(kine, { phase, status });
}
