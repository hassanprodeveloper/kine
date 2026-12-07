// Concurrency limiter (07 §5): slots per provider x model held from `submitting` until the provider reports terminal,
// plus a token bucket for create calls (RPM). Q-1-20: slice 1 reads the manifest; 3.09 replaces `ProviderLimits`.
import type { ModelManifest } from '@kine/schema';

export interface TokenBucket {
  tryTake(): boolean;
  /** Milliseconds until one token is available (0 when available now). */
  msUntil(): number;
  available(): number;
}

export function createTokenBucket(o: { ratePerSec: number; capacity: number; now: () => number }): TokenBucket {
  let tokens = o.capacity;
  let last = o.now();
  const refill = () => {
    const t = o.now();
    tokens = Math.min(o.capacity, tokens + ((t - last) / 1000) * o.ratePerSec);
    last = t;
  };
  return {
    tryTake() {
      refill();
      if (tokens < 1 - 1e-9) return false;
      tokens -= 1;
      return true;
    },
    msUntil() {
      refill();
      return tokens >= 1 - 1e-9 ? 0 : Math.ceil(((1 - tokens) / o.ratePerSec) * 1000);
    },
    available() {
      refill();
      return Math.floor(tokens + 1e-9);
    },
  };
}

export interface LimitSpec {
  slotKey: string;
  slots: number;
  rpmKey: string;
  rpm: number | null;
}

/** Reader port for the effective limits of a (model, resolution); 3.09 swaps in the account-tier setting. */
export type ProviderLimits = (manifest: ModelManifest, resolution: string) => LimitSpec;

/** Manifest limits: `limits.concurrencyDefault` / `limits.rpm`, with `limits.byResolution` (4K) as its own pool (Q-1-5). */
export const manifestLimits: ProviderLimits = (m, resolution) => {
  const base = `${m.provider}|${m.id}`;
  const special = m.limits.byResolution?.[resolution];
  if (special !== undefined) {
    const key = `${base}|${resolution}`;
    return { slotKey: key, slots: special.concurrency, rpmKey: key, rpm: special.rpm };
  }
  return { slotKey: base, slots: m.limits.concurrencyDefault, rpmKey: base, rpm: m.limits.rpm };
};

/**
 * V14-T09 (PL-22, DL-08): the user's stored concurrency for the model's family replaces `concurrencyDefault` and the
 * family shares one slot pool. No stored value (or a 4K `byResolution` pool) = the manifest's own limits.
 */
export function settingsLimits(stored: (provider: string, family: string) => number | null | undefined): ProviderLimits {
  return (m, resolution) => {
    const base = manifestLimits(m, resolution);
    const n = stored(m.provider, m.family);
    if (n === null || n === undefined || m.limits.byResolution?.[resolution] !== undefined) return base;
    const key = `${m.provider}|family:${m.family}`;
    return { ...base, slotKey: key, slots: n };
  };
}

export type Acquire = { ok: true } | { ok: false; reason: 'slots' } | { ok: false; reason: 'rpm'; retryInMs: number };

export interface Limiter {
  /** Takes a slot and an RPM token together, or neither. */
  tryAcquire(spec: LimitSpec): Acquire;
  release(slotKey: string): void;
  /** Counts a job that is already running at the provider (resumed after a restart) without any limit check. */
  hold(slotKey: string): void;
  inUse(slotKey: string): number;
}

export function createLimiter(o: { now: () => number }): Limiter {
  const used = new Map<string, number>();
  const buckets = new Map<string, TokenBucket>();
  const bucketFor = (spec: LimitSpec): TokenBucket | undefined => {
    if (spec.rpm === null) return undefined;
    const id = `${spec.rpmKey}|${spec.rpm}|${spec.slots}`;
    let b = buckets.get(id);
    // Burst is capped at the slot count: creates beyond it cannot run anyway, and an idle minute must not bank 180 submits.
    if (b === undefined) buckets.set(id, (b = createTokenBucket({ ratePerSec: spec.rpm / 60, capacity: Math.max(1, Math.min(spec.rpm, spec.slots)), now: o.now })));
    return b;
  };
  return {
    tryAcquire(spec) {
      if ((used.get(spec.slotKey) ?? 0) >= spec.slots) return { ok: false, reason: 'slots' };
      const bucket = bucketFor(spec);
      if (bucket !== undefined && !bucket.tryTake()) return { ok: false, reason: 'rpm', retryInMs: bucket.msUntil() };
      used.set(spec.slotKey, (used.get(spec.slotKey) ?? 0) + 1);
      return { ok: true };
    },
    hold(slotKey) {
      used.set(slotKey, (used.get(slotKey) ?? 0) + 1);
    },
    release(slotKey) {
      const n = used.get(slotKey) ?? 0;
      if (n > 0) used.set(slotKey, n - 1);
    },
    inUse: (slotKey) => used.get(slotKey) ?? 0,
  };
}
