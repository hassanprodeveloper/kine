// OpenAI error mapper (05 §2 OpenAI rows; sources https://developers.openai.com/api/docs/guides/error-codes and
// https://developers.openai.com/api/docs/guides/image-generation, 2026-12-01).
import type { ErrorCode, KineError } from '@kine/schema';
import { kineError } from '../../errors';
import { redactSecrets, tagMeta, type HttpPhase } from '../http';

export const OPENAI_PROVIDER = 'openai';

const QUOTA_CODES: ReadonlySet<string> = new Set([
  'credit_balance_exhausted',
  'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
  'api_key_spend_limit_exceeded',
]);

/** Body `{ error: { message, type, code } }`. */
export function parseOpenAiBody(body: unknown): { message?: string; type?: string; code?: string } {
  const e = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
  if (typeof e !== 'object' || e === null) return {};
  const b = e as { message?: unknown; type?: unknown; code?: unknown };
  const out: { message?: string; type?: string; code?: string } = {};
  if (typeof b.message === 'string') out.message = b.message;
  if (typeof b.type === 'string') out.type = b.type;
  if (typeof b.code === 'string') out.code = b.code;
  return out;
}

function codeFor(status: number, raw: { message?: string; type?: string; code?: string }): ErrorCode {
  // `moderation_blocked`: HTTP status UNVERIFIED (05 §2), so it is matched by code/type on any status.
  if (raw.code === 'moderation_blocked' || raw.type === 'image_generation_user_error') return 'content_rejected';
  if (status === 401) return 'auth_invalid';
  // 403: region block or unverified organization (message regex /verif/i, UNVERIFIED exact text); both are permission_denied.
  if (status === 403) return 'permission_denied';
  if (status === 429) {
    if (raw.type === 'insufficient_quota' || (raw.code !== undefined && QUOTA_CODES.has(raw.code))) return 'quota_exhausted';
    return 'rate_limited';
  }
  if (status === 503 || raw.code === 'server_is_overloaded') return 'provider_overloaded';
  if (status === 400) return 'invalid_request';
  return 'provider_error'; // 500 and unknown
}

const PROVIDER_SCOPE: ReadonlySet<ErrorCode> = new Set(['quota_exhausted', 'auth_invalid', 'permission_denied']);
const CARD_SCOPE: ReadonlySet<ErrorCode> = new Set(['content_rejected', 'invalid_request', 'provider_overloaded', 'provider_error']);
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['rate_limited', 'provider_overloaded', 'provider_error']);

/** True for the 403 "organization not verified" case (05 §2; message match only, exact text UNVERIFIED). */
export const isOrgNotVerified = (status: number, message: string | undefined): boolean => status === 403 && /verif/i.test(message ?? '');

export function mapOpenAiError(
  status: number,
  body: unknown,
  phase: HttpPhase,
  at: number = Date.now(),
  secrets: readonly string[] = [],
): KineError {
  const raw = parseOpenAiBody(body);
  const providerText = raw.message === undefined ? undefined : redactSecrets(raw.message, secrets);
  const code = codeFor(status, raw);
  const scope = PROVIDER_SCOPE.has(code) ? 'provider' : CARD_SCOPE.has(code) ? 'card' : undefined;
  const message =
    isOrgNotVerified(status, raw.message) ? 'OpenAI needs the organization verified before GPT Image models can be used' : providerText;
  const kine = kineError(code, message && message.length > 0 ? message : `OpenAI request failed (HTTP ${status})`, {
    retryable: RETRYABLE.has(code),
    provider: OPENAI_PROVIDER,
    ...(scope ? { scope } : {}),
    ...(raw.code !== undefined ? { providerCode: raw.code } : {}),
    ...(providerText ? { providerMessage: providerText } : {}),
    at,
  }).kine;
  return tagMeta(kine, { phase, status });
}
