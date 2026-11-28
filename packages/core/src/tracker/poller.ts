// Poller (07 §3, §12): one timer for the whole wheel, never per job. Collects every job due within the next second
// into one batch, spends a per-provider status budget (GET 10 QPS, list 1 QPS), schedules the next check by phase
// with +-10 % jitter, and removes a job on a terminal status. A frozen wheel (offline / provider paused) makes no calls.
import type { KineError } from '@kine/schema';
import { KineErrorException } from '../errors';
import type { Timers } from '../host/ports';
import { metaOf } from '../providers/http';
import { LIST_BY_IDS_THRESHOLD } from '../providers/byteplus/seedance';
import type { ModelAdapter, ProviderStatus } from '../providers/types';
import { backoffDelayMs } from './backoff';
import { jitter, nextPollDelayMs } from './interval';
import { createTokenBucket, type TokenBucket } from './limiter';

export const BATCH_WINDOW_MS = 1_000;
/** BytePlus status budget: half of the documented 20 QPS for GET, the documented 1 QPS for list (07 §3). */
export const GET_QPS = 10;
export const LIST_QPS = 1;
/** On resume every job is due at once, staggered over this window (07 §3). */
export const RESUME_STAGGER_MS = 2_000;
/** List-by-ids takes at most 500 ids per call (`page_size` <= 500, 07 §3). */
export const LIST_MAX_IDS = 500;

export interface PollEntry {
  key: string;
  modelId: string;
  providerJobId: string;
  submittedAt: number;
  /** Expected generation time (EWMA or seed) in ms. */
  expectedMs: number;
  /** `provider_expires_at` (submit + execution_expires_after): polling stops here with one final check. */
  expiresAt?: number;
  nextPollAt: number;
  pollCount: number;
  /** Consecutive failed status calls (drives backoff). */
  failures: number;
  /** The provider last said `queued`. */
  queued: boolean;
  /** Polled one id per call, so a 404 can be pinned on this job (set after a multi-id GET batch failed). */
  solo?: boolean;
}

export interface PollerDeps {
  now(): number;
  random(): number;
  timers: Timers;
  adapterFor(modelId: string): ModelAdapter | undefined;
  /** Every non-terminal status observed (entry already updated: pollCount, nextPollAt). */
  onPoll(entry: PollEntry, status: ProviderStatus): void;
  /** Terminal provider status; the entry is already off the wheel. */
  onTerminal(entry: PollEntry, status: ProviderStatus): void;
  /** Past `expiresAt` and still not terminal after the final check; the entry is off the wheel. */
  onTimeout(entry: PollEntry): void;
  /** A single-GET status call got 404 (task not found, Q-1-107); the entry is off the wheel. Every other failure is retried. */
  onFatal(entry: PollEntry, error: KineError): void;
  onError?(e: unknown): void;
}

export interface Poller {
  add(entry: PollEntry): void;
  get(key: string): PollEntry | undefined;
  remove(key: string): void;
  removeWhere(pred: (e: PollEntry) => boolean): void;
  size(): number;
  pause(): void;
  resume(): void;
  paused(): boolean;
  stop(): void;
}

const TERMINAL: ReadonlySet<ProviderStatus['state']> = new Set(['succeeded', 'failed', 'cancelled', 'expired']);

/** Q-1-107: only a 404 on a single GET is fatal; 401/403/other 4xx and every list-call error are retried until expiry. */
function fatalError(e: unknown, singleGet: boolean): KineError | undefined {
  if (!singleGet || !(e instanceof KineErrorException)) return undefined;
  return metaOf(e)?.status === 404 ? e.kine : undefined;
}

export function createPoller(deps: PollerDeps): Poller {
  const entries = new Map<string, PollEntry>();
  const getBucket: TokenBucket = createTokenBucket({ ratePerSec: GET_QPS, capacity: GET_QPS, now: deps.now });
  const listBucket: TokenBucket = createTokenBucket({ ratePerSec: LIST_QPS, capacity: LIST_QPS, now: deps.now });
  let timer: unknown;
  let armed = false;
  let frozen = false;
  let busy = false;
  let stopped = false;
  /** Earliest time the budget allows another call when jobs were left over. */
  let budgetResumeAt = 0;

  const disarm = () => {
    if (armed) deps.timers.clearTimeout(timer);
    armed = false;
  };
  const arm = () => {
    disarm();
    if (frozen || stopped || busy || entries.size === 0) return;
    let earliest = Number.POSITIVE_INFINITY;
    for (const e of entries.values()) earliest = Math.min(earliest, e.nextPollAt);
    const at = Math.max(earliest, budgetResumeAt);
    armed = true;
    timer = deps.timers.setTimeout(() => {
      armed = false;
      void tick();
    }, Math.max(0, at - deps.now()));
  };

  /** Next check after a non-terminal status: by phase with jitter, never later than the expiry check. */
  const reschedule = (e: PollEntry, t: number) => {
    const delay = jitter(nextPollDelayMs({ elapsedMs: t - e.submittedAt, expectedMs: e.expectedMs, queued: e.queued }), deps.random);
    e.nextPollAt = e.expiresAt !== undefined ? Math.min(t + delay, Math.max(e.expiresAt, t)) : t + delay;
  };

  /** How many of `due` (nearest first) this model group may fetch now, and whether it is a list call. */
  const spend = (count: number): number => {
    if (count > LIST_BY_IDS_THRESHOLD && listBucket.tryTake()) return Math.min(count, LIST_MAX_IDS);
    const n = Math.min(count, LIST_BY_IDS_THRESHOLD, getBucket.available());
    for (let i = 0; i < n; i++) getBucket.tryTake();
    return n;
  };

  /** One failed check for `e`: backoff (Retry-After wins), never later than the expiry check; past expiry it times out. */
  const failEntry = (e: PollEntry, t: number, retryAfterMs?: number) => {
    e.failures++;
    if (e.expiresAt !== undefined && t >= e.expiresAt) {
      entries.delete(e.key);
      deps.onTimeout(e);
      return;
    }
    const next = t + backoffDelayMs({ n: e.failures - 1, random: deps.random, ...(retryAfterMs !== undefined ? { retryAfterMs } : {}) });
    e.nextPollAt = e.expiresAt !== undefined ? Math.min(next, Math.max(e.expiresAt, t)) : next;
  };

  async function pollGroup(modelId: string, group: PollEntry[]): Promise<void> {
    const adapter = deps.adapterFor(modelId);
    if (adapter === undefined) {
      // No adapter right now (not registered yet): retry with backoff, so the job still reaches its expiry.
      deps.onError?.(new Error(`no adapter for ${modelId}`));
      const t = deps.now();
      for (const e of group) if (entries.get(e.key) === e) failEntry(e, t);
      return;
    }
    const singleGet = group.length === 1 && group.length <= LIST_BY_IDS_THRESHOLD;
    let statuses: Map<string, ProviderStatus>;
    try {
      statuses = await adapter.getStatus(group.map((e) => e.providerJobId));
    } catch (err) {
      const t = deps.now();
      const fatal = fatalError(err, singleGet);
      const retryAfterMs = err instanceof KineErrorException ? metaOf(err)?.retryAfterMs : undefined;
      for (const e of group) {
        if (entries.get(e.key) !== e) continue;
        if (fatal !== undefined) {
          entries.delete(e.key);
          deps.onFatal(e, fatal);
          continue;
        }
        // A failed multi-GET cannot say which id caused it: poll them one by one from now on.
        if (group.length > 1 && group.length <= LIST_BY_IDS_THRESHOLD) e.solo = true;
        failEntry(e, t, retryAfterMs);
      }
      return;
    }
    const t = deps.now();
    for (const e of group) {
      if (entries.get(e.key) !== e) continue; // removed while the call was in flight
      const s = statuses.get(e.providerJobId);
      if (s === undefined) {
        failEntry(e, t); // missing from the response counts as one failure
        continue;
      }
      e.failures = 0;
      e.pollCount++;
      if (TERMINAL.has(s.state)) {
        entries.delete(e.key);
        deps.onTerminal(e, s);
        continue;
      }
      e.queued = s.state === 'queued';
      if (e.expiresAt !== undefined && t >= e.expiresAt) {
        entries.delete(e.key); // final check done: stop polling
        deps.onTimeout(e);
        continue;
      }
      reschedule(e, t);
      deps.onPoll(e, s);
    }
  }

  async function tick(): Promise<void> {
    if (frozen || stopped || busy) return;
    busy = true;
    try {
      const t = deps.now();
      const due = [...entries.values()].filter((e) => e.nextPollAt <= t + BATCH_WINDOW_MS).sort((a, b) => a.nextPollAt - b.nextPollAt);
      const byModel = new Map<string, PollEntry[]>();
      for (const e of due) {
        const id = e.solo === true ? `${e.modelId}\u0000${e.key}` : e.modelId;
        const g = byModel.get(id);
        if (g === undefined) byModel.set(id, [e]);
        else g.push(e);
      }
      budgetResumeAt = 0;
      for (const group of byModel.values()) {
        const modelId = group[0]!.modelId;
        const n = spend(group.length);
        if (n < group.length) budgetResumeAt = Math.max(budgetResumeAt, t + (n === 0 ? Math.max(getBucket.msUntil(), 1) : getBucket.msUntil() || 1));
        if (n > 0) await pollGroup(modelId, group.slice(0, n));
      }
    } catch (e) {
      deps.onError?.(e);
    } finally {
      busy = false;
      arm();
    }
  }

  return {
    add(entry) {
      entries.set(entry.key, entry);
      if (!busy) arm();
    },
    get: (key) => entries.get(key),
    remove(key) {
      entries.delete(key);
      if (!busy) arm();
    },
    removeWhere(pred) {
      for (const [k, e] of entries) if (pred(e)) entries.delete(k);
      if (!busy) arm();
    },
    size: () => entries.size,
    pause() {
      frozen = true;
      disarm();
    },
    resume() {
      if (!frozen) return;
      frozen = false;
      const t = deps.now();
      const all = [...entries.values()].sort((a, b) => a.nextPollAt - b.nextPollAt);
      all.forEach((e, i) => void (e.nextPollAt = t + Math.floor((i * RESUME_STAGGER_MS) / all.length)));
      budgetResumeAt = 0;
      if (!busy) arm();
    },
    paused: () => frozen,
    stop() {
      stopped = true;
      disarm();
      entries.clear();
    },
  };
}
