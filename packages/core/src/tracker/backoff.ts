// Backoff (07 §7): full jitter `random(0, min(60 s, 2 s x 2^n))`; a provider `Retry-After` wins when larger.
export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_CAP_MS = 60_000;
/** Transient failures auto-retried at most this many times (07 §7); rate limits are not counted. */
export const MAX_TRANSIENT_RETRIES = 3;

export const backoffCeilingMs = (n: number): number => Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.min(Math.max(n, 0), 30));

export function backoffDelayMs(o: { n: number; random: () => number; retryAfterMs?: number }): number {
  const jittered = Math.floor(o.random() * backoffCeilingMs(o.n));
  return Math.max(o.retryAfterMs ?? 0, jittered);
}
