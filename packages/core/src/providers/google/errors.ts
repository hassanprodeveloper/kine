// Gemini error mapper (05 §2 Gemini rows; sources https://aistudio.google.com/docs/api-errors and
// https://aistudio.google.com/api-reference/generate-content, 2026-12-01). The body is documented as
// `{"error":{"code":"<snake_case>","message":"…"}}`; whether generateContent returns snake_case or the legacy uppercase
// gRPC `status` is UNVERIFIED (P-6), so both are matched.
import type { ErrorCode, KineError } from '@kine/schema';
import { kineError } from '../../errors';
import { redactSecrets, tagMeta, type HttpPhase } from '../http';

export const GOOGLE_PROVIDER = 'google';

export interface GeminiRawError {
  message?: string;
  code?: string;
  status?: string;
}

export function parseGeminiBody(body: unknown): GeminiRawError {
  const e = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
  if (typeof e !== 'object' || e === null) return {};
  const b = e as { message?: unknown; code?: unknown; status?: unknown };
  const out: GeminiRawError = {};
  if (typeof b.message === 'string') out.message = b.message;
  if (typeof b.code === 'string') out.code = b.code;
  else if (typeof b.code === 'number') out.code = String(b.code);
  if (typeof b.status === 'string') out.status = b.status;
  return out;
}

const is = (raw: GeminiRawError, ...names: string[]): boolean =>
  names.some((n) => raw.code?.toLowerCase() === n.toLowerCase() || raw.status?.toLowerCase() === n.toLowerCase());

function codeFor(status: number, raw: GeminiRawError): ErrorCode {
  if (status === 429) return is(raw, 'quota_exceeded') ? 'quota_exhausted' : 'rate_limited';
  if (status === 400) return is(raw, 'failed_precondition') ? 'quota_exhausted' : 'invalid_request';
  if (status === 403) return 'permission_denied';
  if (status === 404) return 'model_not_enabled';
  if (status === 503) return 'provider_overloaded';
  if (status === 504) return 'timeout';
  if (status === 401) return 'auth_invalid';
  return 'provider_error'; // 500 and unknown
}

const PROVIDER_SCOPE: ReadonlySet<ErrorCode> = new Set(['quota_exhausted', 'auth_invalid', 'permission_denied']);
const CARD_SCOPE: ReadonlySet<ErrorCode> = new Set(['content_rejected', 'invalid_request', 'provider_overloaded', 'provider_error']);
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['rate_limited', 'provider_overloaded', 'provider_error', 'timeout']);

export function mapGeminiError(
  status: number,
  body: unknown,
  phase: HttpPhase,
  at: number = Date.now(),
  secrets: readonly string[] = [],
): KineError {
  const raw = parseGeminiBody(body);
  const providerText = raw.message === undefined ? undefined : redactSecrets(raw.message, secrets);
  const code = codeFor(status, raw);
  const scope = PROVIDER_SCOPE.has(code) ? 'provider' : CARD_SCOPE.has(code) ? 'card' : undefined;
  const kine = kineError(code, providerText && providerText.length > 0 ? providerText : `Gemini request failed (HTTP ${status})`, {
    retryable: RETRYABLE.has(code),
    provider: GOOGLE_PROVIDER,
    ...(scope ? { scope } : {}),
    ...(raw.code !== undefined ? { providerCode: raw.code } : {}),
    ...(providerText ? { providerMessage: providerText } : {}),
    at,
  }).kine;
  return tagMeta(kine, { phase, status });
}

const REJECTED_FINISH: ReadonlySet<string> = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT', 'IMAGE_RECITATION']);
const REJECTED_BLOCK: ReadonlySet<string> = new Set(['SAFETY', 'OTHER', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'IMAGE_SAFETY']);

/**
 * A 200 response can still carry a refusal: `promptFeedback.blockReason` or `candidates[0].finishReason` (05 §2).
 * Rejections → `content_rejected`; `NO_IMAGE`/`IMAGE_OTHER` → `provider_error` (auto retry ≤1, UNVERIFIED that it helps);
 * other finish reasons (STOP, MAX_TOKENS, RECITATION, …) are not mapped here. Returns null when nothing is wrong.
 */
export function mapGeminiOutcome(body: unknown, phase: HttpPhase, at: number = Date.now()): KineError | null {
  const b = (typeof body === 'object' && body !== null ? body : {}) as {
    promptFeedback?: { blockReason?: unknown };
    candidates?: Array<{ finishReason?: unknown }>;
  };
  const block = b.promptFeedback?.blockReason;
  const finish = b.candidates?.[0]?.finishReason;
  const rejected = (typeof block === 'string' && REJECTED_BLOCK.has(block) && block) || (typeof finish === 'string' && REJECTED_FINISH.has(finish) && finish);
  if (rejected) {
    return tagMeta(
      kineError('content_rejected', `Gemini rejected the request (${rejected})`, { retryable: false, provider: GOOGLE_PROVIDER, scope: 'card', providerCode: rejected, at }).kine,
      { phase },
    );
  }
  if (finish === 'NO_IMAGE' || finish === 'IMAGE_OTHER') {
    return tagMeta(
      kineError('provider_error', `Gemini returned no image (${finish})`, { retryable: true, provider: GOOGLE_PROVIDER, scope: 'card', providerCode: finish, at }).kine,
      { phase },
    );
  }
  return null;
}
