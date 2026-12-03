// Recovery on project open (04 §3 "Recovery on project open", 07 §11, Q-1-105) and the poll-time auto-retry (07 §7).
//   waiting / paused / generating  -> the tracker (1.27) resumes them when it attaches the project
//   submitting                     -> unknown (`submit_unconfirmed`; tx1 ran, tx2 never did, Q-1-100)
//   unknown                        -> its limiter slot is re-held (07 §5); reconciled against the provider list (V13-T09); a single unclaimed match is tracked, else the user decides
//   downloading                    -> fresh URL from a status call, then the downloader resumes the `.part` (Range)
//   ready / failed / cancelled / lost -> never touched
import { KineErrorSchema, type KineError } from '@kine/schema';
import * as z from 'zod';
import { ulid } from 'ulid';
import { transitionAttempt, type AttemptEvent, type AttemptState } from '../domain/attempt';
import type { Diagnostics } from '../diagnostics/diagnostics.module';
import { scrubError } from '../diagnostics/redact';
import { kineError } from '../errors';
import type { OpenProject } from '../project/service';
import type { ModelAdapter } from '../providers/types';
import type { Downloader } from '../storage/download';
import { backoffDelayMs, MAX_TRANSIENT_RETRIES } from './backoff';
import type { Tracker } from './tracker.module';
import { applyMatch, reconcileAttempt } from './reconcile';
import { syncShotStageEngine } from '../stages/shot-stage';

export type RecoveryAction = 'tracker' | 'mark_unknown' | 'hold_slot' | 'resume_download' | 'none';

/** Total over every attempt state (the `never` default fails the build when a state is added). */
export function recoveryAction(state: AttemptState): RecoveryAction {
  switch (state) {
    case 'waiting':
    case 'paused':
    case 'generating':
      return 'tracker';
    case 'submitting':
      return 'mark_unknown';
    case 'unknown':
      return 'hold_slot';
    case 'downloading':
      return 'resume_download';
    case 'ready':
    case 'failed':
    case 'cancelled':
    case 'lost':
      return 'none';
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

export interface RecoverContext {
  project: Pick<OpenProject, 'id' | 'root' | 'db' | 'events' | 'tx'>;
  now(): number;
  random(): number;
  adapterFor(modelId: string): ModelAdapter | undefined;
  tracker: Pick<Tracker, 'hold'> & Partial<Pick<Tracker, 'track'>>;
  downloader: Pick<Downloader, 'download'>;
  /** Test seam: HTTP dispatcher for result downloads. */
  downloadDispatcher?: import('undici').Dispatcher;
  onError?(where: string, e: unknown): void;
}

/** Strips URLs: diagnostics never carry result or API URLs (07 §9 "URLs kept in memory only"). */

export interface RecoverStats {
  /** Reports seen (scrubbed, no URLs): count and the last `where: message`. */
  errors: number;
  lastError: string | undefined;
}

/** A counter + last scrubbed message, mirroring the tracker's `stats().errors/lastError` (PL-23). */
export function createRecoverDiagnostics(forward?: (where: string, e: unknown) => void, diagnostics?: Pick<Diagnostics, 'count'>): { onError(where: string, e: unknown): void; stats(): RecoverStats } {
  const diag: RecoverStats = { errors: 0, lastError: undefined };
  return {
    onError(where, e) {
      diag.errors++;
      diagnostics?.count('recover', 'error');
      diag.lastError = `${where}: ${scrubError(e)}`;
      try {
        forward?.(where, e);
      } catch {
        // a diagnostics hook must never break recovery
      }
    },
    stats: () => ({ ...diag }),
  };
}

const report = (ctx: RecoverContext, where: string, e: unknown): void => {
  try {
    ctx.onError?.(where, e);
  } catch {
    // diagnostics must never break recovery
  }
};

function step(from: AttemptState, event: AttemptEvent): AttemptState {
  const t = transitionAttempt(from, event);
  if (t === null) throw kineError('internal', `attempt cannot go ${from} --${event.type}-->`);
  return t.state;
}

/** The part of the take's saved request (`card.generate`) that recovery needs. */
const TakeRequestSchema = z.object({ relPath: z.string().min(1) });

function takeRelPathOf(json: string): string | undefined {
  try {
    const r = TakeRequestSchema.safeParse(JSON.parse(json));
    return r.success ? r.data.relPath : undefined;
  } catch {
    return undefined;
  }
}

interface Row {
  id: string;
  take_id: string;
  state: AttemptState;
}

/** Runs the 04 §3 recovery table for one freshly opened project. Never throws: each step reports and carries on. */
export async function recoverProject(ctx: RecoverContext): Promise<void> {
  const { sqlite } = ctx.project.db;
  let rows: Row[] = [];
  try {
    rows = sqlite.prepare('SELECT id, take_id, state FROM attempt ORDER BY created_at, id').all() as Row[];
  } catch (e) {
    report(ctx, 'recover.scan', e);
    return;
  }
  const downloads: Row[] = [];
  const unknowns: Row[] = [];
  for (const r of rows) {
    try {
      switch (recoveryAction(r.state)) {
        case 'mark_unknown':
          markUnknown(ctx, r);
          ctx.tracker.hold(ctx.project.id, r.id);
          break;
        case 'hold_slot':
          ctx.tracker.hold(ctx.project.id, r.id);
          unknowns.push(r);
          break;
        case 'resume_download':
          downloads.push(r);
          break;
        case 'tracker':
        case 'none':
          break;
      }
    } catch (e) {
      report(ctx, 'recover.attempt', e);
    }
  }
  // 07 recovery table: an `unknown` attempt is reconciled again, one at a time (the provider list is QPS 1).
  for (const r of unknowns) await reconcileUnknown(ctx, r).catch((e: unknown) => report(ctx, 'recover.reconcile', e));
  await Promise.all(downloads.map((r) => resumeDownload(ctx, r).catch((e: unknown) => report(ctx, 'recover.download', e))));
}

/** One unknown attempt: a single unclaimed match is tracked; none / ambiguous stay `unknown` for the user. */
async function reconcileUnknown(ctx: RecoverContext, r: Row): Promise<void> {
  const model = ctx.project.db.sqlite.prepare('SELECT model_id FROM take WHERE id = ?').get(r.take_id) as { model_id: string | null } | undefined;
  const out = await reconcileAttempt(ctx.project, model?.model_id ? ctx.adapterFor(model.model_id) : undefined, r.id);
  if (out.result !== 'matched') return;
  applyMatch(ctx.project, { attemptId: r.id, providerJobId: out.providerJobId, now: ctx.now() });
  if (!ctx.tracker.track?.(ctx.project.id, r.id)) ctx.tracker.hold(ctx.project.id, r.id);
}

/** submitting -> unknown in one transaction (04 §3: no `provider_job_id` was ever saved, so the provider may or may not have the task). */
function markUnknown(ctx: RecoverContext, r: Row): void {
  const now = ctx.now();
  const error: KineError = kineError('submit_unconfirmed', 'Submit not confirmed: Kine closed before the provider answered, so it may have started this generation', {
    retryable: false,
    scope: 'card',
    at: now,
  }).kine;
  ctx.project.tx((tx) => {
    const state = step('submitting', { type: 'response_lost' });
    const changed = tx.sqlite.prepare("UPDATE attempt SET state = ?, pause_reason = NULL, error_json = ? WHERE id = ? AND state = 'submitting'").run(state, JSON.stringify(error), r.id).changes;
    if (changed === 0) return; // someone else already moved it: announce nothing
    tx.sqlite.prepare('UPDATE take SET status = ? WHERE id = ?').run(state, r.take_id);
    ctx.project.events.emit([
      { type: 'attempt.updated', entityId: r.id, data: { state, pause_reason: null, error } },
      { type: 'take.upserted', entityId: r.take_id, data: { status: state } },
    ]);
    syncShotStageEngine(tx, ctx.project, now, r.take_id);
  });
}

/** Q-1-94: a fresh `content.video_url` from a status call; `'expired'` when the provider no longer has the result. */
export async function freshResultUrl(adapter: ModelAdapter, providerJobId: string): Promise<{ url: string; expiresAt?: number } | 'expired' | undefined> {
  const status = (await adapter.getStatus([providerJobId])).get(providerJobId);
  if (status === undefined) return undefined;
  if (status.state === 'expired') return 'expired';
  if (status.state !== 'succeeded') return undefined;
  const result = adapter.extractResult(status);
  const url = result.outputs.find((o) => o.url !== undefined)?.url;
  return url === undefined ? undefined : { url, ...(result.urlExpiresAt !== undefined ? { expiresAt: result.urlExpiresAt } : {}) };
}

async function resumeDownload(ctx: RecoverContext, r: Row): Promise<void> {
  const { sqlite } = ctx.project.db;
  const row = sqlite
    .prepare('SELECT j.provider_job_id, j.mode, t.model_id, t.request_json FROM attempt a JOIN job j ON j.attempt_id = a.id JOIN take t ON t.id = a.take_id WHERE a.id = ?')
    .get(r.id) as { provider_job_id: string | null; mode: string; model_id: string | null; request_json: string } | undefined;
  if (row?.mode === 'sync') {
    // Sync jobs (Seedream): no status call can return the result again and the URL lived in memory only, so the take offers Regenerate (04 §3, Q-2-68).
    markLost(ctx, r);
    return;
  }
  if (row === undefined || row.provider_job_id === null || row.model_id === null) throw kineError('internal', `downloading attempt ${r.id} has no provider job`);
  const adapter = ctx.adapterFor(row.model_id);
  if (adapter === undefined) throw kineError('model_unavailable', `no adapter for ${row.model_id}`);
  const relPath = takeRelPathOf(row.request_json);
  if (relPath === undefined) throw kineError('invalid_request', `take of attempt ${r.id} has no valid saved request`);

  const providerJobId = row.provider_job_id;
  const fresh = await freshResultUrl(adapter, providerJobId);
  if (fresh === undefined) throw kineError('provider_error', `no result URL for attempt ${r.id} yet`); // still downloading; next open retries
  if (fresh === 'expired') {
    markLost(ctx, r);
    return;
  }
  await ctx.downloader.download(
    {
      project: ctx.project,
      now: ctx.now,
      ...(ctx.downloadDispatcher ? { dispatcher: ctx.downloadDispatcher } : {}),
      refreshUrl: async (id) => {
        if (id !== r.id) return undefined;
        const again = await freshResultUrl(adapter, providerJobId);
        return again === undefined ? undefined : again === 'expired' ? 'expired' : again.url;
      },
    },
    { attemptId: r.id, url: fresh.url, relPath, role: 'take', ...(fresh.expiresAt !== undefined ? { urlExpiresAt: fresh.expiresAt } : {}) },
  );
}

/** downloading -> lost (`result_expired`): the provider says the result is gone. */
function markLost(ctx: RecoverContext, r: Row): void {
  const now = ctx.now();
  const error: KineError = kineError('result_expired', 'The result link expired before it could be downloaded', { retryable: false, scope: 'card', at: now }).kine;
  ctx.project.tx((tx) => {
    const state = step('downloading', { type: 'expired' });
    const changed = tx.sqlite.prepare("UPDATE attempt SET state = ?, error_json = ?, finished_at = ? WHERE id = ? AND state = 'downloading'").run(state, JSON.stringify(error), now, r.id).changes;
    if (changed === 0) return;
    tx.sqlite.prepare('UPDATE take SET status = ?, finished_at = ? WHERE id = ?').run(state, now, r.take_id);
    ctx.project.events.emit([
      { type: 'attempt.updated', entityId: r.id, data: { state, error, finished_at: now } },
      { type: 'take.upserted', entityId: r.take_id, data: { status: state, finished_at: now } },
    ]);
    syncShotStageEngine(tx, ctx.project, now, r.take_id);
  });
}

// ------------------------------------------------------------------------------------------------ new attempts

/** Inserts attempt n+1 (`waiting`) on `takeId` and announces it; the tracker enqueues it from the committed event (Q-1-40). */
export function insertAttempt(
  project: Pick<OpenProject, 'events' | 'tx' | 'id'>,
  o: { takeId: string; trigger: 'user' | 'auto_retry'; autoRetryCount: number; nextRetryAt: number | null; now: number; emit?: { commandId?: string; clientId: string } },
): { attemptId: string; number: number } {
  return project.tx((tx) => {
    const max = tx.sqlite.prepare('SELECT COALESCE(MAX(number), 0) AS m FROM attempt WHERE take_id = ?').get(o.takeId) as { m: number };
    const number = max.m + 1;
    const attemptId = ulid(o.now);
    tx.sqlite
      .prepare('INSERT INTO attempt (id, take_id, number, trigger, state, auto_retry_count, next_retry_at, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(attemptId, o.takeId, number, o.trigger, 'waiting', o.autoRetryCount, o.nextRetryAt, o.now);
    tx.sqlite.prepare("UPDATE take SET status = 'waiting', finished_at = NULL WHERE id = ?").run(o.takeId);
    syncShotStageEngine(tx, project, o.now, o.takeId, o.trigger === 'user' ? 'start' : 'finish');
    project.events.emit(
      [
        { type: 'take.upserted', entityId: o.takeId, data: { status: 'waiting', finished_at: null } },
        {
          type: 'attempt.updated',
          entityId: attemptId,
          data: { take_id: o.takeId, number, trigger: o.trigger, state: 'waiting', pause_reason: null, error: null, auto_retry_count: o.autoRetryCount, next_retry_at: o.nextRetryAt, created_at: o.now, submitted_at: null, finished_at: null },
        },
      ],
      o.emit,
    );
    return { attemptId, number };
  });
}

export const AUTO_RETRY_CODES: ReadonlySet<string> = new Set(['provider_error', 'provider_overloaded']);

/**
 * 07 §7: a poll-time `provider_error` / `provider_overloaded` (the job has a provider id, so this is not a submit-time
 * rejection) gets up to 3 auto retries, each a new attempt row `trigger='auto_retry'` after full-jitter backoff.
 * Never for content, auth, quota, expiry, not-found or timeout. Returns the new attempt id, or undefined.
 */
export function maybeAutoRetry(ctx: RecoverContext, attemptId: string): string | undefined {
  const { sqlite } = ctx.project.db;
  const row = sqlite
    .prepare(
      `SELECT a.take_id, a.number, a.state, a.error_json, a.auto_retry_count, j.provider_job_id,
              (SELECT MAX(number) FROM attempt WHERE take_id = a.take_id) AS latest
       FROM attempt a LEFT JOIN job j ON j.attempt_id = a.id WHERE a.id = ?`,
    )
    .get(attemptId) as { take_id: string; number: number; state: string; error_json: string | null; auto_retry_count: number; provider_job_id: string | null; latest: number } | undefined;
  if (row === undefined || row.state !== 'failed' || row.provider_job_id === null || row.error_json === null) return undefined;
  if (row.number !== row.latest || row.auto_retry_count >= MAX_TRANSIENT_RETRIES) return undefined;
  let parsed: ReturnType<typeof KineErrorSchema.safeParse>;
  try {
    parsed = KineErrorSchema.safeParse(JSON.parse(row.error_json));
  } catch {
    parsed = KineErrorSchema.safeParse(undefined);
  }
  if (!parsed.success) {
    report(ctx, 'recover.autoRetry', kineError('internal', `attempt ${attemptId} has an unreadable error_json; not auto-retried`));
    return undefined;
  }
  const error = parsed.data;
  if (!error.retryable || !AUTO_RETRY_CODES.has(error.code)) return undefined;
  const now = ctx.now();
  const delay = backoffDelayMs({ n: row.auto_retry_count, random: ctx.random });
  return insertAttempt(ctx.project, { takeId: row.take_id, trigger: 'auto_retry', autoRetryCount: row.auto_retry_count + 1, nextRetryAt: now + delay, now }).attemptId;
}

/** Listener body for committed `attempt.updated` events: auto-retry a failed attempt; a retry that cannot be created is reported, never thrown. */
export function onAttemptUpdated(ctx: RecoverContext, e: { entityId: string; data: { state?: string } }): void {
  if (e.data.state !== 'failed') return;
  try {
    maybeAutoRetry(ctx, e.entityId);
  } catch (err) {
    report(ctx, 'recover.autoRetry', err); // the attempt stays failed; the user's Retry still works
  }
}
