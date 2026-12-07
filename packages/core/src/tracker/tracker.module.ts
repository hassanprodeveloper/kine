// Tracker module (Task 1.27, 07): schedules `waiting` attempts under the limiter, submits them (1.26), polls BytePlus
// jobs adaptively, coalesces tracker writes (250 ms, one tx + one frame) and hands succeeded results to the downloader (1.28).
// Coupling to other modules is by committed events (Q-1-40): this listens to `attempt.updated` `waiting`.
import type { Dispatcher } from 'undici';
import type { KineError } from '@kine/schema';
import * as z from 'zod';
import type { SettingsRepo } from '../app/settings';
import type { Catalog } from '../catalog';
import { transitionAttempt, type AttemptState } from '../domain/attempt';
import { kineError } from '../errors';
import { createDraftBatcher, draftsReady, forwardNotifications, type DraftBatcher } from '../events/notify';
import type { Notifier, Timers } from '../host/ports';
import type { Diagnostics } from '../diagnostics/diagnostics.module';
import { scrubError } from '../diagnostics/redact';
import { defineModule } from '../modules';
import type { OpenProject, ProjectService } from '../project/service';
import { createProviderPauses, pausingCode, type ProviderPauses } from '../providers/pause';
import type { ModelAdapter, ProviderResult, ProviderStatus } from '../providers/types';
import type { AssetRole, Downloader } from '../storage/download';
import { saveB64ToAsset } from '../storage/save-b64';
import { backoffDelayMs } from './backoff';
import { createDirtyFlusher, type DirtyFlusher } from './flusher';
import { durationBucket, expectedSec, jitter, latencyKey, nextPollDelayMs, seedLatencySec, updateEwma } from './interval';
import { createLimiter, manifestLimits, settingsLimits, type ProviderLimits } from './limiter';
import { createProviderSettingsRepo } from '../app/provider-settings';
import type { PollSettings } from '../providers/adapters';
import { createPoller, type PollEntry } from './poller';
import { clearResultUrls, rememberResultUrl } from './result-urls';
import { submitAttempt } from './submitter';
import { syncShotStageEngine } from '../stages/shot-stage';

declare module '../modules' {
  interface EngineServices {
    tracker: Tracker;
  }
}

/** What the flusher applies for one attempt in a single transaction (07 §4). */
interface Patch {
  providerStatus?: string;
  pollCount?: number;
  nextPollAt?: number;
  resultUrlExpiresAt?: number | null;
  terminal?: boolean;
  transition?: 'succeeded' | 'fail';
  error?: KineError | null;
  finishedAt?: number | null;
  usage?: Record<string, number>;
  nextRetryAt?: number | null;
}

export interface TrackerDeps {
  now(): number;
  random(): number;
  timers: Timers;
  /** V14-T08: committed `notification.raised` events go here (desktop: host RPC `notify`). */
  notifier?: Notifier;
  /** V15-T05: called with the number of running attempts (held slots) each time it changes (desktop: host RPC `jobs.inFlight`). */
  onInFlight?(count: number): void;
  /** Draft batch window, default 60 s (09 §3). */
  draftWindowMs?: number;
  projects: Pick<ProjectService, 'onOpened' | 'onClosed'>;
  catalog: Pick<Catalog, 'get'>;
  /** From `ctx.get('adapters').for` (Q-1-100). */
  adapterFor(modelId: string): ModelAdapter | undefined;
  /** From `ctx.get('adapters').pollSettings`; absent = every provider polls with the default settings. */
  pollSettingsFor?(provider: string): PollSettings | undefined;
  settings: Pick<SettingsRepo, 'get' | 'set'>;
  downloader: Pick<Downloader, 'download'> & Partial<Pick<Downloader, 'probe'>>;
  limits?: ProviderLimits;
  /** Per-provider pause (PV4): a paused provider's unsent attempts wait as `provider_paused`. Absent = nothing pauses. */
  pauses?: ProviderPauses;
  /** Test seam: HTTP dispatcher for result downloads. */
  downloadDispatcher?: Dispatcher;
  /** Diagnostics hook (the engine's `diagnose` pattern); receives the raw error, the tracker also keeps a scrubbed copy. */
  onError?(where: string, e: unknown): void;
  /** Engine diagnostics port (V15-T08): error counter per module; absent in unit rigs. */
  diagnostics?: Pick<Diagnostics, 'count'>;
}

export interface TrackerStats {
  queued: number;
  /** Diagnostics seen (scrubbed, no URLs): count and the last `where: message`. */
  errors: number;
  lastError: string | undefined;
  polling: number;
  slotsInUse(slotKey: string): number;
  /** Why the tracker is paused (`offline`, H15), null while running. */
  pauseReason: 'offline' | 'disk_full' | null;
}

export interface Tracker {
  /** Starts tracking a project (also called for every project the service opens). */
  attach(project: OpenProject): void;
  detach(projectId: string): void;
  /** Schedules a `waiting` attempt (normally triggered by its `attempt.updated` event). */
  enqueue(projectId: string, attemptId: string): void;
  /**
   * Frees the limiter slot an attempt holds. `unknown` and thrown submits keep their slot (07 §5) until the
   * reconciler or the user's confirm decides; 1.33 calls this then. Idempotent.
   */
  release(attemptId: string): void;
  /**
   * Re-holds the slot of an `unknown` attempt after a restart (07 §5, Q-1-107; the tracker only holds slots it acquired).
   * Idempotent; false when the attempt, its take request or its model has no limits.
   */
  hold(projectId: string, attemptId: string): boolean;
  /** Puts a `generating` attempt (e.g. one just matched by `attempt.confirmUnknown`) on the wheel, due now, holding its slot. */
  track(projectId: string, attemptId: string): boolean;
  /** Offline / provider paused (07 §3): the wheel and the queue make no calls. */
  pause(reason?: 'offline' | 'disk_full'): void;
  resume(): void;
  /** `provider.resume` (PV4): releases that provider's `provider_paused` attempts to the scheduler in script order; returns how many. */
  releaseProvider(provider: string): number;
  stats(): TrackerStats;
  stop(): void;
}

interface Queued {
  attemptId: string;
  modelId: string | null;
  resolution: string;
  createdAt: number;
  notBefore: number;
}

interface ProjectTracker {
  project: OpenProject;
  flusher: DirtyFlusher<Patch>;
  queue: Queued[];
  /** Attempts this tracker owns right now: queued, submitting or on the wheel. */
  known: Set<string>;
  waits: Map<string, number>;
  off: () => void;
  closed: boolean;
}

interface JobMeta {
  pt: ProjectTracker;
  attemptId: string;
  modelId: string;
  resolution: string;
  durationSec: number;
  submittedAt: number;
}

interface AttemptRow {
  id: string;
  state: AttemptState;
  pause_reason: string | null;
  next_retry_at: number | null;
  submitted_at: number | null;
  take_created: number;
  model_id: string | null;
  request_json: string;
}

const ATTEMPT_SQL = `SELECT a.id, a.state, a.pause_reason, a.next_retry_at, a.submitted_at, t.created_at AS take_created, t.model_id, t.request_json
  FROM attempt a JOIN take t ON t.id = a.take_id WHERE a.id = ?`;

// Image takes (Seedream sheets) have no duration or resolution: they key the limiter on the model alone (Q-2-47).
const RequestSchema = z.object({
  durationSec: z.number().optional(),
  settings: z.object({ resolution: z.string().optional() }).catchall(z.unknown()),
  relPath: z.string().optional(),
  assetRole: z.string().optional(),
});
interface RequestFacts {
  resolution: string;
  durationSec: number;
  relPath: string | undefined;
  /** `request_json.assetRole ?? 'take'` (Q-2-47). */
  role: AssetRole;
}

const ASSET_ROLES = new Set<string>(['sheet', 'keyframe', 'take', 'voice_ref', 'import', 'proxy', 'poster', 'frame_sample', 'export'] satisfies AssetRole[]);

/** The take's saved request (written by `card.generate`); `undefined` when it is not valid - never guessed. */
function requestFacts(json: string): RequestFacts | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  const r = RequestSchema.safeParse(raw);
  if (!r.success) return undefined;
  const role = r.data.assetRole ?? 'take';
  if (!ASSET_ROLES.has(role)) return undefined;
  return { resolution: r.data.settings.resolution ?? '', durationSec: r.data.durationSec ?? 0, relPath: r.data.relPath, role: role as AssetRole };
}

export function createTracker(deps: TrackerDeps): Tracker {
  const limits = deps.limits ?? manifestLimits;
  const limiter = createLimiter({ now: deps.now });
  const projects = new Map<string, ProjectTracker>();
  const jobs = new Map<string, JobMeta>();
  /** Slots held per attempt from acquire until terminal / release(): `unknown` and thrown submits keep theirs (07 §5). */
  const holds = new Map<string, { pt: ProjectTracker; slotKey: string }>();
  const diag: { errors: number; last: string | undefined } = { errors: 0, last: undefined };
  const report = (where: string, e: unknown) => {
    diag.errors++;
    diag.last = `${where}: ${scrubError(e)}`;
    deps.diagnostics?.count('tracker', 'error');
    try {
      deps.onError?.(where, e);
    } catch {
      // a diagnostics hook must never break the tracker
    }
  };
  let lastInFlight = 0;
  const emitInFlight = () => {
    if (holds.size === lastInFlight) return;
    lastInFlight = holds.size;
    try {
      deps.onInFlight?.(lastInFlight);
    } catch {
      // a host hook must never break the tracker
    }
  };
  const releaseHold = (attemptId: string) => {
    const h = holds.get(attemptId);
    if (h === undefined) return;
    holds.delete(attemptId);
    emitInFlight();
    limiter.release(h.slotKey);
    schedulePump();
  };
  let paused = false;
  let pauseReason: 'offline' | 'disk_full' | null = null;
  let pumpQueued = false;
  let pumpTimer: unknown;
  let pumpTimerArmed = false;

  const errorFor = (modelId: string, code: 'provider_error' | 'timeout', message: string): KineError =>
    kineError(code, message, { retryable: false, scope: 'card', provider: deps.catalog.get(modelId)?.provider ?? 'byteplus', at: deps.now() }).kine;

  // ------------------------------------------------------------------------------------------------ flusher apply
  function applyBatch(project: OpenProject, batch: ReadonlyMap<string, Patch>): void {
    project.tx((tx) => {
      for (const [attemptId, p] of batch) {
        const sets: string[] = [];
        const args: unknown[] = [];
        const add = (col: string, v: unknown) => {
          sets.push(`${col} = ?`);
          args.push(v);
        };
        if (p.providerStatus !== undefined) add('provider_status', p.providerStatus);
        if (p.pollCount !== undefined) add('poll_count', p.pollCount);
        if (p.nextPollAt !== undefined) add('next_poll_at', p.nextPollAt);
        if (p.resultUrlExpiresAt !== undefined) add('result_url_expires_at', p.resultUrlExpiresAt);
        if (p.terminal !== undefined) add('terminal', p.terminal ? 1 : 0);
        if (sets.length > 0) tx.sqlite.prepare(`UPDATE job SET ${sets.join(', ')} WHERE attempt_id = ?`).run(...args, attemptId);

        if (p.nextRetryAt !== undefined) {
          tx.sqlite.prepare('UPDATE attempt SET next_retry_at = ? WHERE id = ?').run(p.nextRetryAt, attemptId);
          project.events.emit([{ type: 'attempt.updated', entityId: attemptId, data: { next_retry_at: p.nextRetryAt } }]);
        }
        if (p.transition !== undefined) {
          const row = tx.sqlite.prepare('SELECT state, take_id FROM attempt WHERE id = ?').get(attemptId) as { state: AttemptState; take_id: string } | undefined;
          if (row === undefined) continue;
          const next = transitionAttempt(row.state, { type: p.transition });
          if (next === null) {
            report('transition', kineError('internal', `attempt ${attemptId}: ${p.transition} not allowed from ${row.state}`));
            continue;
          }
          const finished = next.state === 'downloading' ? null : (p.finishedAt ?? deps.now());
          tx.sqlite
            .prepare('UPDATE attempt SET state = ?, pause_reason = NULL, error_json = ?, finished_at = ? WHERE id = ?')
            .run(next.state, p.error ? JSON.stringify(p.error) : null, finished, attemptId);
          tx.sqlite
            .prepare('UPDATE take SET status = ?, finished_at = ?, usage_json = COALESCE(?, usage_json) WHERE id = ?')
            .run(next.state, finished, p.usage ? JSON.stringify(p.usage) : null, row.take_id);
          project.events.emit([
            { type: 'attempt.updated', entityId: attemptId, data: { state: next.state, pause_reason: null, error: p.error ?? null, finished_at: finished } },
            { type: 'take.upserted', entityId: row.take_id, data: { status: next.state, finished_at: finished, ...(p.usage ? { usage: p.usage } : {}) } },
          ]);
          syncShotStageEngine(tx, project, deps.now(), row.take_id);
        }
      }
    });
  }

  // ------------------------------------------------------------------------------------------------ scheduling
  const schedulePump = () => {
    if (pumpQueued) return;
    pumpQueued = true;
    void Promise.resolve().then(() => {
      pumpQueued = false;
      pump();
    });
  };

  function pump(): void {
    if (paused) return;
    if (pumpTimerArmed) {
      deps.timers.clearTimeout(pumpTimer);
      pumpTimerArmed = false;
    }
    const t = deps.now();
    let wake = Number.POSITIVE_INFINITY;
    for (const pt of projects.values()) {
      for (const q of [...pt.queue]) {
        if (q.notBefore > t) {
          wake = Math.min(wake, q.notBefore);
          continue;
        }
        const manifest = q.modelId !== null ? deps.catalog.get(q.modelId) : undefined;
        if (manifest !== undefined && deps.pauses?.isPaused(manifest.provider) === true) {
          holdPaused(pt, q);
          continue;
        }
        // An unknown model has no limits; the submitter fails it with `model_unavailable`.
        const spec = manifest !== undefined ? limits(manifest, q.resolution) : undefined;
        if (spec !== undefined) {
          const got = limiter.tryAcquire(spec);
          if (!got.ok) {
            if (got.reason === 'rpm') wake = Math.min(wake, t + got.retryInMs);
            continue;
          }
          holds.set(q.attemptId, { pt, slotKey: spec.slotKey });
          emitInFlight();
        }
        pt.queue.splice(pt.queue.indexOf(q), 1);
        void run(pt, q);
      }
    }
    if (Number.isFinite(wake)) {
      pumpTimerArmed = true;
      pumpTimer = deps.timers.setTimeout(() => {
        pumpTimerArmed = false;
        pump();
      }, Math.max(0, wake - t));
    }
  }

  /** A paused provider's unsent attempt stays `waiting` with `provider_paused`; the queue forgets it until Resume. */
  function holdPaused(pt: ProjectTracker, q: Queued): void {
    pt.queue.splice(pt.queue.indexOf(q), 1);
    pt.known.delete(q.attemptId);
    try {
      pt.project.tx((tx) => {
        // One OS notification per pause (09 §3): only the first held attempt raises it (shortcut: per film, not per provider).
        const first = tx.sqlite.prepare("SELECT 1 FROM attempt WHERE pause_reason = 'provider_paused' LIMIT 1").get() === undefined;
        tx.sqlite.prepare("UPDATE attempt SET pause_reason = 'provider_paused' WHERE id = ? AND state = 'waiting'").run(q.attemptId);
        pt.project.events.emit([
          { type: 'attempt.updated', entityId: q.attemptId, data: { state: 'waiting', pause_reason: 'provider_paused' } },
          ...(first
            ? [{ type: 'notification.raised' as const, entityId: q.attemptId, data: { kind: 'paused' as const, title: 'Generation paused', body: 'A provider is paused. Waiting shots resume when you resume it.', target: { projectId: pt.project.id } } }]
            : []),
        ]);
      });
    } catch (e) {
      report('hold-paused', e);
    }
  }

  /** The pause is on the provider, so every queued attempt of it is held by the next pump. */
  function pauseProvider(provider: string, code: 'quota_exhausted' | 'auth_invalid'): void {
    deps.pauses?.pause(provider, code, deps.now());
    schedulePump();
  }

  function releaseProvider(provider: string): number {
    let n = 0;
    for (const pt of projects.values()) {
      if (pt.closed) continue;
      try {
        const ids = pt.project.tx((tx) => {
          const rows = tx.sqlite
            .prepare(
              `SELECT a.id FROM attempt a JOIN take t ON t.id = a.take_id
               WHERE a.state = 'waiting' AND a.pause_reason = 'provider_paused' AND t.provider = ? ORDER BY t.created_at, a.created_at`,
            )
            .all(provider) as { id: string }[];
          for (const r of rows) {
            tx.sqlite.prepare('UPDATE attempt SET pause_reason = NULL WHERE id = ?').run(r.id);
            // The `waiting` event is what enqueues it (attach listener); nothing new is created.
            pt.project.events.emit([{ type: 'attempt.updated', entityId: r.id, data: { state: 'waiting', pause_reason: null } }]);
          }
          return rows.map((r) => r.id);
        });
        n += ids.length;
      } catch (e) {
        report('release-provider', e);
      }
    }
    return n;
  }

  async function run(pt: ProjectTracker, q: Queued): Promise<void> {
    let outcome;
    try {
      outcome = await submitAttempt({ project: pt.project, adapterFor: deps.adapterFor, now: deps.now }, q.attemptId);
    } catch (e) {
      // DL-29: a create is never retried; the slot stays held until the reconciler / user resolves it (Q-1-107).
      report('submit', e);
      pt.known.delete(q.attemptId);
      return;
    }
    if (outcome.state === 'completed') {
      // Sync result (Q-2-47): the call returned, so the limiter slot is free; downloading / saving does not hold one (07 §5).
      pt.waits.delete(q.attemptId);
      pt.known.delete(q.attemptId);
      releaseHold(q.attemptId);
      if (!pt.closed && outcome.result !== undefined) finishSync(pt, q, outcome.result);
      return;
    }
    if (outcome.state === 'generating') {
      pt.waits.delete(q.attemptId);
      if (pt.closed || !trackJob(pt, q.attemptId)) {
        pt.known.delete(q.attemptId);
        releaseHold(q.attemptId);
      }
      return;
    }
    if (outcome.state === 'unknown') {
      pt.known.delete(q.attemptId);
      // Async: the slot stays held until the reconciler (1.33) calls release(). Sync: there is no reconcile and the request is
      // finished from Kine's side, so the slot is freed now (Q-2-73).
      if (deps.adapterFor(q.modelId ?? '')?.mode === 'sync') releaseHold(q.attemptId);
      return;
    }
    releaseHold(q.attemptId); // waiting / failed: nothing is running at the provider
    if (outcome.pausedProvider !== undefined) {
      pt.waits.delete(q.attemptId);
      pt.known.delete(q.attemptId);
      pauseProvider(outcome.pausedProvider.provider, outcome.pausedProvider.code);
      return;
    }
    if (outcome.state === 'waiting' && !pt.closed) {
      // 429 / not sent: jittered backoff, Retry-After wins when larger (07 §7); rate limits are never given up on.
      const n = pt.waits.get(q.attemptId) ?? 0;
      pt.waits.set(q.attemptId, n + 1);
      const retryAfterMs = outcome.nextRetryAt !== undefined ? Math.max(0, outcome.nextRetryAt - deps.now()) : undefined;
      const notBefore = deps.now() + backoffDelayMs({ n, random: deps.random, ...(retryAfterMs !== undefined ? { retryAfterMs } : {}) });
      pt.flusher.patch(q.attemptId, { nextRetryAt: notBefore });
      pt.queue.push({ ...q, notBefore });
      schedulePump();
      return;
    }
    pt.known.delete(q.attemptId);
  }

  /** Hands a sync result to the downloader (URL) or the atomic b64 writer; both commit through `.part` -> rename (07 §9). */
  function finishSync(pt: ProjectTracker, q: Queued, result: ProviderResult): void {
    const row = pt.project.db.sqlite.prepare(ATTEMPT_SQL).get(q.attemptId) as AttemptRow | undefined;
    const facts = row !== undefined ? requestFacts(row.request_json) : undefined;
    const out = result.outputs[0];
    if (facts?.relPath === undefined || out === undefined) {
      report('download', kineError('internal', `take of attempt ${q.attemptId} has no relPath or result`));
      return;
    }
    const { relPath, role } = facts;
    if (out.url !== undefined) {
      const url = out.url;
      deps.downloader
        .download(
          { project: pt.project, now: deps.now, ...(deps.downloadDispatcher ? { dispatcher: deps.downloadDispatcher } : {}) },
          { attemptId: q.attemptId, url, relPath, role, completesAttempt: true, ...(result.urlExpiresAt !== undefined ? { urlExpiresAt: result.urlExpiresAt } : {}) },
        )
        // The URL stays in memory for identity registration (Q-2-25); dropped at expiry, project close (detach) or restart.
        .then((r) => {
          if (result.urlExpiresAt !== undefined) rememberResultUrl(r.assetId, url, result.urlExpiresAt, deps.now(), pt.project.id);
        })
        .catch((e: unknown) => report('download', e));
    } else if (out.b64 !== undefined) {
      // Same commit path as a URL download, including the ffprobe check the downloader holds (Q-2-68).
      saveB64ToAsset({ project: pt.project, now: deps.now, probe: deps.downloader.probe?.() }, { attemptId: q.attemptId, b64: out.b64, relPath, role, mime: out.mime }).catch((e: unknown) => report('download', e));
    }
  }

  function enqueue(pt: ProjectTracker, attemptId: string): void {
    if (pt.closed || pt.known.has(attemptId)) return;
    const row = pt.project.db.sqlite.prepare(ATTEMPT_SQL).get(attemptId) as AttemptRow | undefined;
    if (row === undefined || row.state !== 'waiting' || row.pause_reason !== null) return;
    const facts = requestFacts(row.request_json);
    if (facts === undefined) {
      report('enqueue', kineError('invalid_request', `take of attempt ${attemptId} has no valid saved request`));
      return;
    }
    const q: Queued = { attemptId, modelId: row.model_id, resolution: facts.resolution, createdAt: row.take_created, notBefore: row.next_retry_at ?? 0 };
    // FIFO by take created_at (3.08 replaces this ordering with script order).
    let i = pt.queue.length;
    while (i > 0 && pt.queue[i - 1]!.createdAt > q.createdAt) i--;
    pt.queue.splice(i, 0, q);
    pt.known.add(attemptId);
    schedulePump();
  }

  // ------------------------------------------------------------------------------------------------ polling
  const poller = createPoller({
    now: deps.now,
    random: deps.random,
    timers: deps.timers,
    adapterFor: deps.adapterFor,
    ...(deps.pollSettingsFor !== undefined ? { pollSettingsFor: deps.pollSettingsFor } : {}),
    onError: (e) => {
      report('poller', e);
      // A poll answered with quota / auth pauses the provider's new submits; running jobs keep polling (09 §3).
      const kine = (e as { kine?: { code: string; provider?: string } } | null)?.kine;
      const code = kine !== undefined ? pausingCode(kine.code) : null;
      if (code !== null && kine?.provider !== undefined) pauseProvider(kine.provider, code);
    },
    onPoll(entry, status) {
      const meta = jobs.get(entry.key);
      meta?.pt.flusher.patch(meta.attemptId, { providerStatus: status.raw, pollCount: entry.pollCount, nextPollAt: entry.nextPollAt });
    },
    onTerminal(entry, status) {
      const meta = jobs.get(entry.key);
      if (meta === undefined) return;
      jobs.delete(entry.key);
      try {
        if (status.state === 'succeeded') succeed(meta, entry, status);
        else fail(meta, status.raw, failureOf(meta.modelId, status));
      } catch (e) {
        report('terminal', e);
      }
    },
    onTimeout(entry) {
      const meta = jobs.get(entry.key);
      if (meta === undefined) return;
      jobs.delete(entry.key);
      fail(meta, 'timeout', errorFor(meta.modelId, 'timeout', 'The provider did not finish before the execution limit'));
    },
    onFatal(entry) {
      // Only a 404 on a single GET reaches here (Q-1-107): the provider no longer has the task.
      const meta = jobs.get(entry.key);
      if (meta === undefined) return;
      jobs.delete(entry.key);
      fail(meta, 'not_found', errorFor(meta.modelId, 'provider_error', 'The provider no longer has this task'));
    },
  });

  /** failed -> the provider's mapped error; expired / cancelled -> `provider_error`, never auto-retried (05:93). */
  function failureOf(modelId: string, s: ProviderStatus): KineError {
    if (s.state === 'failed') return s.error ?? errorFor(modelId, 'provider_error', 'The provider reported the task as failed');
    if (s.state === 'expired') return errorFor(modelId, 'provider_error', 'The provider reports this task as expired');
    return errorFor(modelId, 'provider_error', 'The provider cancelled this task');
  }

  function finish(meta: JobMeta): void {
    releaseHold(meta.attemptId);
    meta.pt.known.delete(meta.attemptId);
  }

  function fail(meta: JobMeta, providerStatus: string, error: KineError): void {
    finish(meta);
    if (meta.pt.closed) return;
    meta.pt.flusher.patch(meta.attemptId, { providerStatus, terminal: true, transition: 'fail', error, finishedAt: deps.now() });
  }

  function succeed(meta: JobMeta, entry: PollEntry, status: ProviderStatus): void {
    finish(meta);
    const { pt } = meta;
    if (pt.closed) return;
    const adapter = deps.adapterFor(meta.modelId);
    const result = adapter?.extractResult(status);
    const url = result?.outputs.find((o) => o.url !== undefined)?.url;
    if (result === undefined || url === undefined) {
      pt.flusher.patch(meta.attemptId, { providerStatus: status.raw, terminal: true, transition: 'fail', error: errorFor(meta.modelId, 'provider_error', 'The provider returned no result file'), finishedAt: deps.now() });
      return;
    }
    recordLatency(meta);
    pt.flusher.patch(meta.attemptId, {
      providerStatus: status.raw,
      pollCount: entry.pollCount,
      terminal: true,
      transition: 'succeeded',
      error: null,
      resultUrlExpiresAt: result.urlExpiresAt ?? null,
      ...(result.usage !== undefined ? { usage: result.usage } : {}),
    });
    pt.flusher.flush(); // the downloader needs the attempt in `downloading` before it starts
    if (pt.flusher.pending() > 0) return; // the write failed and is being retried; the download is picked up on resume
    const row = pt.project.db.sqlite.prepare(ATTEMPT_SQL).get(meta.attemptId) as AttemptRow | undefined;
    const saved = row !== undefined ? requestFacts(row.request_json) : undefined;
    const relPath = saved?.relPath;
    if (saved === undefined || relPath === undefined) {
      report('download', kineError('internal', `take of attempt ${meta.attemptId} has no relPath`));
      return;
    }
    deps.downloader
      .download(
        { project: pt.project, now: deps.now, ...(deps.downloadDispatcher ? { dispatcher: deps.downloadDispatcher } : {}), refreshUrl: (id) => refreshUrl(pt, meta.modelId, id) },
        { attemptId: meta.attemptId, url, relPath, role: saved.role, ...(result.urlExpiresAt !== undefined ? { urlExpiresAt: result.urlExpiresAt } : {}) },
      )
      .catch((e: unknown) => report('download', e));
  }

  /** Q-1-94: re-GET the task for a fresh `content.video_url`; `'expired'` when the provider no longer has the result. */
  async function refreshUrl(pt: ProjectTracker, modelId: string, attemptId: string): Promise<string | 'expired' | undefined> {
    const job = pt.project.db.sqlite.prepare('SELECT provider_job_id FROM job WHERE attempt_id = ?').get(attemptId) as { provider_job_id: string | null } | undefined;
    const adapter = deps.adapterFor(modelId);
    if (job?.provider_job_id == null || adapter === undefined) return undefined;
    const status = (await adapter.getStatus([job.provider_job_id])).get(job.provider_job_id);
    if (status === undefined) return undefined;
    if (status.state === 'expired') return 'expired';
    if (status.state !== 'succeeded') return undefined;
    return adapter.extractResult(status).outputs.find((o) => o.url !== undefined)?.url;
  }

  /** EWMA alpha 0.3 of observed `submitted_at -> succeeded`, in `settings['tracker.latencyEwma']` (Q-1-18). */
  function recordLatency(meta: JobMeta): void {
    const manifest = deps.catalog.get(meta.modelId);
    if (manifest === undefined) return;
    const key = latencyKey(meta.modelId, meta.resolution, durationBucket(meta.durationSec));
    const stored = deps.settings.get('tracker.latencyEwma');
    const prev = stored[key] ?? seedLatencySec(manifest, meta.resolution, meta.durationSec);
    deps.settings.set('tracker.latencyEwma', { ...stored, [key]: updateEwma(prev, (deps.now() - meta.submittedAt) / 1000) });
  }

  /** Puts a `generating` job on the wheel. Returns false when its row is incomplete. */
  function trackJob(pt: ProjectTracker, attemptId: string, resumed = false): boolean {
    const row = pt.project.db.sqlite
      .prepare(
        `SELECT a.submitted_at, j.provider_job_id, j.provider_expires_at, j.model_id, j.next_poll_at, t.request_json
         FROM attempt a JOIN job j ON j.attempt_id = a.id JOIN take t ON t.id = a.take_id WHERE a.id = ?`,
      )
      .get(attemptId) as { submitted_at: number | null; provider_job_id: string | null; provider_expires_at: number | null; model_id: string; next_poll_at: number | null; request_json: string } | undefined;
    const manifest = row !== undefined ? deps.catalog.get(row.model_id) : undefined;
    if (row === undefined || row.provider_job_id === null || row.submitted_at === null || manifest === undefined) return false;
    const facts = requestFacts(row.request_json);
    if (facts === undefined) {
      report('track', kineError('invalid_request', `take of attempt ${attemptId} has no valid saved request`));
      return false;
    }
    const { resolution, durationSec } = facts;
    const expectedMs = expectedSec(manifest, deps.settings.get('tracker.latencyEwma'), resolution, durationSec) * 1000;
    const t = deps.now();
    const key = `${pt.project.id}:${attemptId}`;
    const first = t + jitter(nextPollDelayMs({ elapsedMs: t - row.submitted_at, expectedMs, queued: false }), deps.random);
    jobs.set(key, { pt, attemptId, modelId: row.model_id, resolution, durationSec, submittedAt: row.submitted_at });
    poller.add({
      key,
      modelId: row.model_id,
      providerJobId: row.provider_job_id,
      submittedAt: row.submitted_at,
      expectedMs,
      ...(row.provider_expires_at !== null ? { expiresAt: row.provider_expires_at } : {}),
      nextPollAt: resumed ? t : first,
      pollCount: 0,
      failures: 0,
      queued: false,
    });
    return true;
  }

  /** The limiter spec of an attempt's model + resolution, or undefined when it cannot be derived. */
  function specOf(pt: ProjectTracker, attemptId: string): ReturnType<ProviderLimits> | undefined {
    const row = pt.project.db.sqlite.prepare(ATTEMPT_SQL).get(attemptId) as AttemptRow | undefined;
    if (row === undefined || row.model_id === null) return undefined;
    const facts = requestFacts(row.request_json);
    const manifest = deps.catalog.get(row.model_id);
    return facts !== undefined && manifest !== undefined ? limits(manifest, facts.resolution) : undefined;
  }

  function holdSlot(pt: ProjectTracker, attemptId: string): boolean {
    if (holds.has(attemptId)) return true;
    const spec = specOf(pt, attemptId);
    if (spec === undefined) return false;
    limiter.hold(spec.slotKey);
    holds.set(attemptId, { pt, slotKey: spec.slotKey });
    emitInFlight();
    return true;
  }

  function track(pt: ProjectTracker, attemptId: string): boolean {
    if (pt.closed || jobs.has(`${pt.project.id}:${attemptId}`)) return false;
    holdSlot(pt, attemptId);
    pt.known.add(attemptId);
    if (trackJob(pt, attemptId, true)) return true;
    pt.known.delete(attemptId);
    releaseHold(attemptId);
    return false;
  }

  // ------------------------------------------------------------------------------------------------ notifications (V14-T08)
  function noteReady(project: OpenProject, batcher: DraftBatcher, takeId: string): void {
    try {
      const r = project.db.sqlite
        .prepare("SELECT s.scene_id AS scene_id FROM take t JOIN card c ON c.id = t.card_id JOIN shot s ON s.id = c.shot_id WHERE t.id = ? AND t.kind = 'draft'")
        .get(takeId) as { scene_id: string } | undefined;
      if (r !== undefined) batcher.add(r.scene_id);
    } catch (e) {
      report('notify.ready', e);
    }
  }

  function raiseDraftsReady(project: OpenProject, sceneId: string, count: number): void {
    try {
      const sc = project.db.sqlite.prepare('SELECT folder_name FROM scene WHERE id = ?').get(sceneId) as { folder_name: string } | undefined;
      const data = draftsReady(project.id, sceneId, sc?.folder_name ?? '', count);
      project.tx(() => project.events.emit([{ type: 'notification.raised', entityId: sceneId, data }]));
    } catch (e) {
      report('notify.raise', e);
    }
  }

  // ------------------------------------------------------------------------------------------------ projects
  function attach(project: OpenProject): void {
    if (projects.has(project.id) || project.readOnly) return;
    const flusher = createDirtyFlusher<Patch>({ timers: deps.timers, apply: (batch) => applyBatch(project, batch), onError: (e) => report('flush', e) });
    const pt: ProjectTracker = {
      project,
      flusher,
      queue: [],
      known: new Set(),
      waits: new Map(),
      off: () => undefined,
      closed: false,
    };
    // V14-T08: a draft turning ready is counted per scene; one `drafts_ready` per batch window. Notifications reach the host notifier.
    const batcher: DraftBatcher = createDraftBatcher({
      timers: deps.timers,
      ...(deps.draftWindowMs !== undefined ? { windowMs: deps.draftWindowMs } : {}),
      flush: (sceneId, count) => raiseDraftsReady(project, sceneId, count),
    });
    const offs = [
      project.events.on('attempt.updated', (e) => {
        if (e.data.state === 'waiting') enqueue(pt, e.entityId);
      }),
      project.events.on('take.upserted', (e) => {
        if (e.data.status === 'ready') noteReady(project, batcher, e.entityId);
      }),
      forwardNotifications(project.events, deps.notifier),
      () => batcher.stop(),
    ];
    pt.off = () => offs.forEach((f) => f());
    projects.set(project.id, pt);

    // Resume (07 §11): waiting attempts are scheduled; generating jobs go back on the wheel, due now.
    const sqlite = project.db.sqlite;
    try {
      for (const r of sqlite.prepare("SELECT id FROM attempt WHERE state = 'waiting' ORDER BY created_at").all() as { id: string }[]) enqueue(pt, r.id);
    } catch (e) {
      report('resume.waiting', e);
    }
    let live: { id: string; model_id: string }[] = [];
    try {
      live = sqlite
        .prepare("SELECT a.id, j.model_id FROM attempt a JOIN job j ON j.attempt_id = a.id WHERE a.state = 'generating' AND j.terminal = 0 AND j.provider_job_id IS NOT NULL")
        .all() as { id: string; model_id: string }[];
    } catch (e) {
      report('resume.generating', e);
    }
    for (const r of live) {
      try {
        const take = sqlite.prepare('SELECT request_json FROM take WHERE id = (SELECT take_id FROM attempt WHERE id = ?)').get(r.id) as { request_json: string } | undefined;
        const facts = take !== undefined ? requestFacts(take.request_json) : undefined;
        const manifest = deps.catalog.get(r.model_id);
        if (facts === undefined) {
          report('resume', kineError('invalid_request', `take of attempt ${r.id} has no valid saved request`));
          continue;
        }
        const spec = manifest !== undefined ? limits(manifest, facts.resolution) : undefined;
        if (spec !== undefined) {
          limiter.hold(spec.slotKey);
          holds.set(r.id, { pt, slotKey: spec.slotKey });
          emitInFlight();
        }
        pt.known.add(r.id);
        if (!trackJob(pt, r.id, true)) {
          pt.known.delete(r.id);
          releaseHold(r.id);
        }
      } catch (e) {
        report('resume', e);
      }
    }
  }

  function detach(projectId: string): void {
    const pt = projects.get(projectId);
    if (pt === undefined) return;
    pt.closed = true;
    clearResultUrls(projectId);
    pt.off();
    pt.flusher.dispose();
    poller.removeWhere((e) => e.key.startsWith(`${projectId}:`));
    for (const [k, m] of jobs) if (m.pt === pt) jobs.delete(k);
    for (const [id, h] of [...holds]) if (h.pt === pt) releaseHold(id);
    projects.delete(projectId);
    schedulePump();
  }

  deps.projects.onOpened(attach);
  deps.projects.onClosed(detach);

  return {
    attach,
    detach,
    enqueue(projectId, attemptId) {
      const pt = projects.get(projectId);
      if (pt !== undefined) enqueue(pt, attemptId);
    },
    release: releaseHold,
    hold(projectId, attemptId) {
      const pt = projects.get(projectId);
      return pt !== undefined && !pt.closed && holdSlot(pt, attemptId);
    },
    track(projectId, attemptId) {
      const pt = projects.get(projectId);
      return pt !== undefined && track(pt, attemptId);
    },
    pause(reason: 'offline' | 'disk_full' = 'offline') {
      paused = true;
      pauseReason = reason;
      poller.pause();
      if (pumpTimerArmed) deps.timers.clearTimeout(pumpTimer);
      pumpTimerArmed = false;
    },
    resume() {
      paused = false;
      pauseReason = null;
      poller.resume();
      schedulePump();
    },
    releaseProvider,
    stats: () => ({
      queued: [...projects.values()].reduce((n, pt) => n + pt.queue.length, 0),
      errors: diag.errors,
      lastError: diag.last,
      polling: poller.size(),
      slotsInUse: (k) => limiter.inUse(k),
      pauseReason,
    }),
    stop() {
      for (const id of [...projects.keys()]) detach(id);
      poller.stop();
      if (pumpTimerArmed) deps.timers.clearTimeout(pumpTimer);
      pumpTimerArmed = false;
    },
  };
}

export const trackerModule = defineModule({
  id: 'tracker',
  dependsOn: ['project', 'app-db', 'catalog', 'adapters', 'downloader', 'diagnostics'],
  init(ctx) {
    const adapters = ctx.get('adapters');
    const createPauses = () =>
      createProviderPauses({
        credentials: ctx.get('credentials'),
        events: ctx.get('appEvents'),
        run: (fn) => ctx.get('appDb').sqlite.transaction(fn)(),
      });
    const tracker = createTracker({
      now: () => ctx.now(),
      random: Math.random,
      timers: ctx.host.timers,
      ...(ctx.host.notifier !== undefined ? { notifier: ctx.host.notifier } : {}),
      ...(ctx.host.jobs !== undefined ? { onInFlight: (n: number) => ctx.host.jobs!.inFlight(n) } : {}),
      projects: ctx.get('projects'),
      catalog: ctx.get('catalog'),
      adapterFor: (id) => adapters.for(id),
      pollSettingsFor: (p) => adapters.pollSettings(p),
      settings: ctx.get('settings'),
      limits: settingsLimits((p, f) => createProviderSettingsRepo(ctx.get('appDb')).get(p, f)?.concurrency),
      downloader: ctx.get('downloader'),
      ...(ctx.has('diagnostics') ? { diagnostics: ctx.get('diagnostics') } : {}),
      // Resolved at call time: the vault and app-stream modules are not tracker dependencies, and unit rigs omit them.
      pauses: {
        isPaused: (p) => ctx.has('credentials') && createPauses().isPaused(p),
        pause: (p, code, at) => (ctx.has('credentials') && ctx.has('appEvents') ? createPauses().pause(p, code, at) : undefined),
      },
    });
    ctx.provide('tracker', tracker);
  },
  stop(ctx) {
    if (ctx.has('tracker')) ctx.get('tracker').stop();
  },
});

export default trackerModule;
