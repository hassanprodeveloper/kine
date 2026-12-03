// Unknown-submit reconcile (07 "Unknown submits", V13-T09, PLAN 3.12): list the provider's recent tasks, keep the ones in the
// submit window with equal params that no other job row owns; exactly one -> matched, 0 -> none, >1 -> ambiguous.
// Never submits anything. Sync models (no `listForReconcile`) always answer `none`.
import type { OpenProject } from '../project/service';
import type { ModelAdapter, ReconcileCandidate } from '../providers/types';
import { transitionAttempt } from '../domain/attempt';
import { kineError } from '../errors';
import { syncShotStageForTake } from '../stages/shot-stage';

/** 07: created_at ∈ [submit_started_at − 5 s, submit_started_at + 120 s]. */
export const WINDOW_BEFORE_MS = 5_000;
export const WINDOW_AFTER_MS = 120_000;

export type ReconcileOutcome = { result: 'matched'; providerJobId: string } | { result: 'none' } | { result: 'ambiguous'; candidates: ReconcileCandidate[] };

type Db = Pick<OpenProject, 'db'>;

/** The request params a candidate must equal (07: resolution, ratio, duration, draft); a field the take never set is not compared. */
function wanted(requestJson: string): Record<string, unknown> {
  try {
    const r = JSON.parse(requestJson) as { settings?: Record<string, unknown>; durationSec?: unknown };
    const s = r.settings ?? {};
    return { resolution: s['resolution'], ratio: s['ratio'], duration: s['duration'] ?? r.durationSec, draft: s['draft'] };
  } catch {
    return {};
  }
}

export async function reconcileAttempt(project: Db, adapter: ModelAdapter | undefined, attemptId: string): Promise<ReconcileOutcome> {
  const row = project.db.sqlite
    .prepare('SELECT t.model_id, t.request_json, j.mode, j.submit_started_at, j.idem_key FROM attempt a JOIN take t ON t.id = a.take_id LEFT JOIN job j ON j.attempt_id = a.id WHERE a.id = ?')
    .get(attemptId) as { model_id: string | null; request_json: string; mode: string | null; submit_started_at: number | null; idem_key: string | null } | undefined;
  if (row === undefined || row.model_id === null || row.submit_started_at === null || row.mode === 'sync' || adapter?.listForReconcile === undefined) return { result: 'none' };
  const listed = await adapter.listForReconcile({
    model: row.model_id,
    since: row.submit_started_at - WINDOW_BEFORE_MS,
    until: row.submit_started_at + WINDOW_AFTER_MS,
    idemKey: row.idem_key ?? '',
  });
  const want = wanted(row.request_json);
  const claimed = project.db.sqlite.prepare('SELECT 1 AS x FROM job WHERE provider_job_id = ? AND attempt_id <> ?');
  const hits = listed.filter(
    (c) =>
      (c.createdAt === undefined || (c.createdAt >= row.submit_started_at! - WINDOW_BEFORE_MS && c.createdAt <= row.submit_started_at! + WINDOW_AFTER_MS)) &&
      Object.entries(want).every(([k, v]) => v === undefined || c[k] === undefined || String(c[k]) === String(v)) &&
      claimed.get(c.providerJobId, attemptId) === undefined,
  );
  if (hits.length === 1) return { result: 'matched', providerJobId: hits[0]!.providerJobId };
  return hits.length === 0 ? { result: 'none' } : { result: 'ambiguous', candidates: hits };
}

/** unknown -> generating on `providerJobId` in one transaction (the `match` write path, shared by the command and recovery). */
export function applyMatch(
  project: Pick<OpenProject, 'id' | 'db' | 'events' | 'tx'>,
  o: { attemptId: string; providerJobId: string; now: number; emit?: { commandId?: string; clientId: string } },
): void {
  project.tx((tx) => {
    const row = tx.sqlite.prepare('SELECT a.take_id, a.state, j.submit_started_at FROM attempt a LEFT JOIN job j ON j.attempt_id = a.id WHERE a.id = ?').get(o.attemptId) as
      | { take_id: string; state: Parameters<typeof transitionAttempt>[0]; submit_started_at: number | null }
      | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown attempt ${o.attemptId}`, { at: o.now });
    const t = transitionAttempt(row.state, { type: 'reconciled' });
    if (t === null) throw kineError('invalid_request', `attempt is ${row.state}; only an unknown submit can be confirmed`, { at: o.now });
    const state = t.state;
    const submittedAt = row.submit_started_at ?? o.now;
    const jobRows = tx.sqlite.prepare('UPDATE job SET provider_job_id = ?, provider_expires_at = NULL, terminal = 0 WHERE attempt_id = ?').run(o.providerJobId, o.attemptId).changes;
    if (jobRows === 0) throw kineError('invalid_request', 'This attempt has no submit record to match against', { at: o.now }); // rolls the transaction back
    tx.sqlite.prepare('UPDATE attempt SET state = ?, pause_reason = NULL, error_json = NULL, submitted_at = ?, finished_at = NULL WHERE id = ?').run(state, submittedAt, o.attemptId);
    tx.sqlite.prepare('UPDATE take SET status = ?, finished_at = NULL WHERE id = ?').run(state, row.take_id);
    project.events.emit(
      [
        { type: 'attempt.updated', entityId: o.attemptId, data: { state, pause_reason: null, error: null, submitted_at: submittedAt, finished_at: null } },
        { type: 'take.upserted', entityId: row.take_id, data: { status: state, finished_at: null } },
      ],
      o.emit,
    );
    syncShotStageForTake(tx, { projectId: project.id, now: o.now, emit: (i) => project.events.emit(i, o.emit) }, row.take_id, 'finish');
  });
}
