// Idempotent submit (07 §8, 04 §3; DL-29, Q-1-8, Q-1-15, Q-1-90).
//   tx 1 (sync): attempt waiting -> submitting + job{idem_key, submit_started_at}   -- before any HTTP
//   HTTP create (never auto-retried)
//   tx 2 (sync): classify the outcome:
//     2xx with a task id                          -> generating (job.provider_job_id)
//     failed before request bytes were sent       -> waiting    (the provider never saw it; job row removed)
//     429 (rate limited, nothing created)         -> waiting    with next_retry_at (Retry-After)
//     definitive 4xx                              -> failed     (classified, not billed)
//     5xx, 2xx without id, error after send       -> unknown    (`submit_unconfirmed`; reconcile or user decides)
//   Sync adapters (Seedream, Q-2-47) answer with `completed` instead of a task id:
//     URL result                                  -> downloading (`sync_url`); the tracker downloads it
//     b64 result                                  -> stays submitting until `saveB64ToAsset` commits (`sync_ready`)
//     (both: job.terminal = 1; a crash or timeout before the answer is `unknown`, no reconcile, 07 §8)
import type { KineError } from '@kine/schema';
import { ulid } from 'ulid';
import * as z from 'zod';
import { transitionAttempt, type AttemptEvent, type AttemptState } from '../domain/attempt';
import { KineErrorException, kineError } from '../errors';
import type { OpenProject } from '../project/service';
import { metaOf } from '../providers/http';
import { pausingCode, type PausingCode } from '../providers/pause';
import type { GenerationRequest, ModelAdapter, ProviderPayload, ProviderResult } from '../providers/types';
import { encodeRefs, planRefs, type EncodedRef } from './resolve-refs';
import { syncShotStageEngine } from '../stages/shot-stage';

export interface SubmitContext {
  project: Pick<OpenProject, 'tx' | 'events' | 'id' | 'root'>;
  /** The adapter for a manifest id (`take.model_id`), or undefined when none is registered. */
  adapterFor(modelId: string): ModelAdapter | undefined;
  now(): number;
  /** ULID source for `job.id` and `job.idem_key`. */
  newId?(): string;
  signal?: AbortSignal;
}

export interface SubmitOutcome {
  state: 'generating' | 'waiting' | 'unknown' | 'failed' | 'completed';
  error?: KineError;
  providerJobId?: string;
  /** Set for `completed` (sync adapters): the image, as a URL or base64. In memory only; never stored or emitted. */
  result?: ProviderResult;
  /** Set when a rate limit asks the attempt to wait. */
  nextRetryAt?: number;
  /** Set when the provider refused for quota or auth (PV4): the attempt waits as `provider_paused` and the provider pauses. */
  pausedProvider?: { provider: string; code: PausingCode };
}

interface AttemptRow { id: string; take_id: string; state: AttemptState }
interface TakeRow { id: string; model_id: string | null; request_json: string }
const RequestJsonSchema = z.object({ prompt: z.string(), settings: z.record(z.string(), z.unknown()), references: z.array(z.unknown()).optional() });
interface Prepared { adapter: ModelAdapter; payload: ProviderPayload; jobId: string; idemKey: string; takeId: string; provider: string; modelId: string }

function step(from: AttemptState, event: AttemptEvent): AttemptState {
  const t = transitionAttempt(from, event);
  if (t === null) throw kineError('internal', `attempt cannot go ${from} --${event.type}-->`);
  return t.state;
}

function parseRequest(json: string): { prompt: string; settings: Record<string, unknown>; references?: unknown[] | undefined } {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    throw kineError('invalid_request', 'The saved request for this take is not valid JSON');
  }
  const r = RequestJsonSchema.safeParse(v);
  if (!r.success) throw kineError('invalid_request', 'The saved request for this take has no prompt or settings');
  return r.data;
}

type Failure =
  | { kind: 'rejected'; error: KineError }
  | { kind: 'waiting'; error: KineError; nextRetryAt: number | null }
  | { kind: 'paused'; error: KineError; code: PausingCode }
  | { kind: 'unknown'; error: KineError };

/** DL-29 / Q-1-15 classification of a failed create call. Anything not provably unsent counts as maybe sent. */
export function classifySubmitFailure(e: unknown, now: number, provider: string): Failure {
  const unconfirmed = (cause?: KineError): Failure => ({
    kind: 'unknown',
    error: kineError('submit_unconfirmed', 'Submit not confirmed: the provider may have started this generation', {
      retryable: false,
      scope: 'card',
      provider,
      at: now,
      ...(cause?.providerCode ? { providerCode: cause.providerCode } : {}),
      ...(cause?.providerMessage ? { providerMessage: cause.providerMessage } : {}),
    }).kine,
  });
  if (!(e instanceof KineErrorException)) return unconfirmed();
  const meta = metaOf(e);
  const kine = e.kine;
  if (meta?.phase === 'before_send') {
    // A missing key is a configuration error, not a transient network one.
    if (meta.reason === 'no_key') return { kind: 'rejected', error: kine };
    return { kind: 'waiting', error: kine, nextRetryAt: null };
  }
  if (kine.code === 'submit_unconfirmed') return unconfirmed(kine);
  // Quota / auth refusals pause the provider (PV4, 09:82-84); the provider never created anything, so the attempt waits.
  const pausing = pausingCode(kine.code);
  if (pausing !== null) return { kind: 'paused', error: kine, code: pausing };
  const status = meta?.status;
  if (status === 429 || (kine.code === 'rate_limited' && status !== undefined && status < 500)) {
    return { kind: 'waiting', error: kine, nextRetryAt: meta?.retryAfterMs !== undefined ? now + meta.retryAfterMs : null };
  }
  if (status !== undefined && status >= 400 && status < 500) return { kind: 'rejected', error: kine };
  return unconfirmed(kine); // 5xx, or a transport error after the request may have been written
}

function memoThrowing<A, R>(f: (a: A) => R): (a: A) => R {
  const seen = new Map<A, { v: R } | { e: unknown }>();
  return (a) => {
    if (!seen.has(a)) {
      try {
        seen.set(a, { v: f(a) });
      } catch (e) {
        seen.set(a, { e });
      }
    }
    const r = seen.get(a)!;
    if ('e' in r) throw r.e;
    return r.v;
  };
}

const hasImage = (r: ProviderResult): boolean => r.outputs[0] !== undefined && (r.outputs[0].url !== undefined || r.outputs[0].b64 !== undefined);

export async function submitAttempt(rawCtx: SubmitContext, attemptId: string): Promise<SubmitOutcome> {
  const ctx = { ...rawCtx, adapterFor: memoThrowing(rawCtx.adapterFor) }; // the pre-step and tx 1 must not call the registry twice
  const newId = ctx.newId ?? (() => ulid(ctx.now()));
  const { events } = ctx.project;

  // ---- references: planned from the DB, encoded off the main loop, before the transaction (05 §7) ----
  let resolved: { refs: EncodedRef[] } | { error: unknown } = { refs: [] };
  try {
    const plan = ctx.project.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT t.model_id AS model_id, t.request_json AS request_json FROM attempt a JOIN take t ON t.id = a.take_id WHERE a.id = ?').get(attemptId) as
        | { model_id: string | null; request_json: string }
        | undefined;
      const adapter = row?.model_id ? ctx.adapterFor(row.model_id) : undefined;
      if (row === undefined || adapter === undefined) return undefined;
      const { references } = parseRequest(row.request_json);
      if (references === undefined || references.length === 0) return undefined;
      return { adapter, list: planRefs(tx.sqlite, references, { seedance: adapter.manifest.provider === 'byteplus' && adapter.manifest.modality === 'video' }) };
    });
    if (plan !== undefined) resolved = { refs: await encodeRefs(ctx.project.root, plan.list, { imageMaxBytes: plan.adapter.manifest.capabilities.refs.imageMaxBytes }) };
  } catch (e) {
    resolved = { error: e };
  }

  // ---- tx 1: validate, build the payload, then write submitting + job in one transaction ----
  const prep = ctx.project.tx((tx): Prepared | SubmitOutcome => {
    const now = ctx.now();
    const attempt = tx.sqlite.prepare('SELECT id, take_id, state FROM attempt WHERE id = ?').get(attemptId) as AttemptRow | undefined;
    if (attempt === undefined) throw kineError('invalid_request', `unknown attempt ${attemptId}`, { at: now });
    if (attempt.state !== 'waiting') throw kineError('invalid_request', `attempt ${attemptId} is ${attempt.state}, not waiting`, { at: now });
    const take = tx.sqlite.prepare('SELECT id, model_id, request_json FROM take WHERE id = ?').get(attempt.take_id) as TakeRow | undefined;
    if (take === undefined) throw kineError('invalid_request', `attempt ${attemptId} has no take`, { at: now });

    // Pre-flight failures end the attempt without a job row or an HTTP call.
    const rejectBeforeSend = (error: KineError): SubmitOutcome => {
      step(step('waiting', { type: 'slot' }), { type: 'fail' });
      tx.sqlite.prepare("UPDATE attempt SET state = 'failed', pause_reason = NULL, error_json = ?, finished_at = ? WHERE id = ?").run(JSON.stringify(error), now, attempt.id);
      tx.sqlite.prepare("UPDATE take SET status = 'failed', finished_at = ? WHERE id = ?").run(now, take.id);
      events.emit([
        { type: 'attempt.updated', entityId: attempt.id, data: { state: 'failed', pause_reason: null, error, finished_at: now } },
        { type: 'take.upserted', entityId: take.id, data: { status: 'failed', finished_at: now } },
      ]);
      syncShotStageEngine(tx, ctx.project, now, take.id);
      return { state: 'failed', error };
    };
    const reject = (e: KineErrorException): SubmitOutcome => rejectBeforeSend({ ...e.kine, scope: e.kine.scope ?? 'card', at: now });

    const adapter = take.model_id === null ? undefined : ctx.adapterFor(take.model_id);
    if (adapter === undefined) return reject(kineError('model_unavailable', `No adapter is available for ${take.model_id ?? 'this take'}`, { at: now }));
    let payload: ProviderPayload;
    try {
      const { prompt, settings } = parseRequest(take.request_json);
      if ('error' in resolved) throw resolved.error;
      const files = resolved.refs;
      const count = (k: string) => files.filter((f) => f.kind === k).length;
      const req: GenerationRequest & { prompt: string; refFiles: EncodedRef[] } = {
        modelId: adapter.manifest.id,
        modes: [],
        params: settings,
        refs: { images: count('image'), videos: count('video'), audios: count('audio') },
        prompt,
        refFiles: files,
      };
      const block = adapter.validate(req).find((i) => i.severity === 'block');
      if (block !== undefined) return reject(kineError('invalid_request', block.message, { at: now }));
      payload = adapter.buildPayload(req, files);
    } catch (e) {
      if (e instanceof KineErrorException) return reject(e);
      throw e;
    }

    const jobId = newId();
    const idemKey = newId();
    const provider = adapter.manifest.provider;
    step('waiting', { type: 'slot' });
    tx.sqlite.prepare("UPDATE attempt SET state = 'submitting', pause_reason = NULL, next_retry_at = NULL WHERE id = ?").run(attempt.id);
    tx.sqlite.prepare("UPDATE take SET status = 'submitting' WHERE id = ?").run(take.id);
    syncShotStageEngine(tx, ctx.project, now, take.id);
    tx.sqlite
      .prepare('INSERT INTO job (id, attempt_id, provider, model_id, idem_key, mode, submit_started_at) VALUES (?,?,?,?,?,?,?)')
      .run(jobId, attempt.id, provider, adapter.manifest.id, idemKey, adapter.mode, now);
    events.emit([
      { type: 'attempt.updated', entityId: attempt.id, data: { state: 'submitting', pause_reason: null, next_retry_at: null } },
      { type: 'take.upserted', entityId: take.id, data: { status: 'submitting' } },
    ]);
    return { adapter, payload, jobId, idemKey, takeId: take.id, provider, modelId: adapter.manifest.id };
  });
  if ('state' in prep) return prep;

  // ---- HTTP create: no retry of any kind (DL-29) ----
  let accepted: { providerJobId: string; expiresAt?: number } | undefined;
  let completed: ProviderResult | undefined;
  let failure: Failure | undefined;
  try {
    const res = await prep.adapter.submit(prep.payload, { idemKey: prep.idemKey, signal: ctx.signal ?? new AbortController().signal });
    if (res.kind === 'accepted') accepted = res;
    else if (prep.adapter.mode === 'sync' && hasImage(res.result)) completed = res.result;
    else failure = classifySubmitFailure(undefined, ctx.now(), prep.provider); // an async adapter cannot answer synchronously; an empty answer may still be billed
  } catch (e) {
    failure = classifySubmitFailure(e, ctx.now(), prep.provider);
  }

  // ---- tx 2: record the outcome ----
  return ctx.project.tx((tx): SubmitOutcome => {
    const now = ctx.now();
    const patch = (state: AttemptState, extra: { error?: KineError | null; nextRetryAt?: number | null; submittedAt?: number; finishedAt?: number; usage?: Record<string, number> }) => {
      tx.sqlite
        .prepare('UPDATE attempt SET state = ?, pause_reason = NULL, error_json = ?, next_retry_at = ?, submitted_at = COALESCE(?, submitted_at), finished_at = ? WHERE id = ?')
        .run(state, extra.error ? JSON.stringify(extra.error) : null, extra.nextRetryAt ?? null, extra.submittedAt ?? null, extra.finishedAt ?? null, attemptId);
      tx.sqlite
        .prepare('UPDATE take SET status = ?, finished_at = ?, usage_json = COALESCE(?, usage_json) WHERE id = ?')
        .run(state, extra.finishedAt ?? null, extra.usage ? JSON.stringify(extra.usage) : null, prep.takeId);
      events.emit([
        {
          type: 'attempt.updated',
          entityId: attemptId,
          data: {
            state,
            pause_reason: null,
            error: extra.error ?? null,
            next_retry_at: extra.nextRetryAt ?? null,
            ...(extra.submittedAt !== undefined ? { submitted_at: extra.submittedAt } : {}),
            finished_at: extra.finishedAt ?? null,
          },
        },
        { type: 'take.upserted', entityId: prep.takeId, data: { status: state, finished_at: extra.finishedAt ?? null, ...(extra.usage ? { usage: extra.usage } : {}) } },
      ]);
      syncShotStageEngine(tx, ctx.project, now, prep.takeId);
    };

    if (accepted !== undefined) {
      step('submitting', { type: 'accepted' });
      tx.sqlite
        .prepare('UPDATE job SET provider_job_id = ?, provider_expires_at = ? WHERE id = ?')
        .run(accepted.providerJobId, accepted.expiresAt ?? null, prep.jobId);
      patch('generating', { submittedAt: now });
      return { state: 'generating', providerJobId: accepted.providerJobId };
    }
    if (completed !== undefined) {
      // Sync answer (Q-2-47): the provider reported the image, so the job is terminal; a URL goes to `downloading`,
      // a b64 stays `submitting` until the file commit (`sync_ready`, saveB64ToAsset).
      const first = completed.outputs[0]!;
      tx.sqlite.prepare('UPDATE job SET terminal = 1, result_url_expires_at = ? WHERE id = ?').run(first.url !== undefined ? (completed.urlExpiresAt ?? null) : null, prep.jobId);
      if (first.url !== undefined) {
        step('submitting', { type: 'sync_url' });
        patch('downloading', { submittedAt: now, ...(completed.usage ? { usage: completed.usage } : {}) });
      } else {
        tx.sqlite.prepare('UPDATE attempt SET submitted_at = ? WHERE id = ?').run(now, attemptId);
        if (completed.usage) tx.sqlite.prepare('UPDATE take SET usage_json = ? WHERE id = ?').run(JSON.stringify(completed.usage), prep.takeId);
        events.emit([
          { type: 'attempt.updated', entityId: attemptId, data: { submitted_at: now } },
          ...(completed.usage ? [{ type: 'take.upserted' as const, entityId: prep.takeId, data: { usage: completed.usage } }] : []),
        ]);
      }
      return { state: 'completed', result: completed };
    }
    const f = failure ?? classifySubmitFailure(undefined, now, prep.provider); // defensive: no outcome means maybe sent
    if (f.kind === 'waiting') {
      // Not sent (or rate limited): nothing exists at the provider, so the job row goes and the next submit writes a new one.
      step('submitting', { type: 'transient' });
      tx.sqlite.prepare('DELETE FROM job WHERE id = ?').run(prep.jobId);
      tx.sqlite.prepare("UPDATE attempt SET state = 'waiting', pause_reason = NULL, error_json = NULL, next_retry_at = ?, finished_at = NULL WHERE id = ?").run(f.nextRetryAt, attemptId);
      tx.sqlite.prepare("UPDATE take SET status = 'waiting', finished_at = NULL WHERE id = ?").run(prep.takeId);
      events.emit([
        { type: 'attempt.updated', entityId: attemptId, data: { state: 'waiting', pause_reason: null, next_retry_at: f.nextRetryAt } },
        { type: 'take.upserted', entityId: prep.takeId, data: { status: 'waiting' } },
      ]);
      syncShotStageEngine(tx, ctx.project, now, prep.takeId);
      return { state: 'waiting', error: f.error, ...(f.nextRetryAt !== null ? { nextRetryAt: f.nextRetryAt } : {}) };
    }
    if (f.kind === 'paused') {
      step('submitting', { type: 'transient' });
      tx.sqlite.prepare('DELETE FROM job WHERE id = ?').run(prep.jobId);
      tx.sqlite.prepare("UPDATE attempt SET state = 'waiting', pause_reason = 'provider_paused', error_json = NULL, next_retry_at = NULL, finished_at = NULL WHERE id = ?").run(attemptId);
      tx.sqlite.prepare("UPDATE take SET status = 'waiting', finished_at = NULL WHERE id = ?").run(prep.takeId);
      events.emit([
        { type: 'attempt.updated', entityId: attemptId, data: { state: 'waiting', pause_reason: 'provider_paused', next_retry_at: null } },
        { type: 'take.upserted', entityId: prep.takeId, data: { status: 'waiting' } },
      ]);
      syncShotStageEngine(tx, ctx.project, now, prep.takeId);
      return { state: 'waiting', error: f.error, pausedProvider: { provider: prep.provider, code: f.code } };
    }
    if (f.kind === 'rejected') {
      step('submitting', { type: 'fail' });
      tx.sqlite.prepare('UPDATE job SET terminal = 1 WHERE id = ?').run(prep.jobId);
      patch('failed', { error: f.error, finishedAt: now });
      return { state: 'failed', error: f.error };
    }
    step('submitting', { type: 'response_lost' });
    patch('unknown', { error: f.error });
    return { state: 'unknown', error: f.error };
  });
}
