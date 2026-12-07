// Shot `shot` stage follows generation (V2-T13, DL-109): derived from the shot and the takes of its `shot_video` card, written
// through `moveStage` in the transaction that changed the take or `approved_at` (02 §stage_record). Nearest pattern: domain/scene-status.ts.
import type { StageRecord } from '@kine/schema';
import type { ProjectTx } from '../project/hooks';
import type { OpenProject } from '../project/service';
import { moveStage, type StageEnv } from './repo';

export type ShotStageCause = 'start' | 'finish' | 'approve';

const RUNNING = new Set(['waiting', 'submitting', 'generating', 'downloading', 'paused']);
const FAILED = new Set(['failed', 'lost', 'unknown']);

/** The status 04 §"Stage ledger" gives a shot from its takes: approved, running, ready, failed, else draft. */
export function deriveShotStageStatus(tx: Pick<ProjectTx, 'sqlite'>, shotId: string): StageRecord['status'] | null {
  const shot = tx.sqlite.prepare('SELECT approved_at FROM shot WHERE id = ?').get(shotId) as { approved_at: number | null } | undefined;
  if (shot === undefined) return null;
  if (shot.approved_at !== null) return 'confirmed';
  const takes = tx.sqlite
    .prepare(
      "SELECT t.status FROM take t JOIN card c ON c.id = t.card_id WHERE c.shot_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.number DESC",
    )
    .all(shotId) as { status: string }[];
  if (takes.some((t) => RUNNING.has(t.status))) return 'generating';
  if (takes.some((t) => t.status === 'ready')) return 'awaiting_confirmation';
  const newest = takes[0];
  if (newest !== undefined && FAILED.has(newest.status)) return 'failed';
  return 'draft';
}

/**
 * Moves the shot's `shot` stage to the status its takes imply. A `needs_review` (or `skipped`) row moves only on `start` or
 * `approve` (04 §"Stage ledger"); a `finish` leaves it. No shot → no-op. Event reason: `user` for `start`/`approve`, `engine` for `finish`.
 */
export function syncShotStage(tx: Pick<ProjectTx, 'sqlite' | 'orm'>, env: StageEnv, shotId: string, cause: ShotStageCause): void {
  const status = deriveShotStageStatus(tx, shotId);
  if (status === null) return;
  const cur = tx.sqlite.prepare("SELECT status FROM stage_record WHERE project_id = ? AND subject_type = 'shot' AND subject_id = ? AND stage = 'shot'").get(env.projectId, shotId) as
    | { status: string }
    | undefined;
  if ((cur?.status === 'needs_review' || cur?.status === 'skipped') && cause === 'finish') return;
  moveStage(tx.orm, env, { subjectType: 'shot', subjectId: shotId, stage: 'shot', status, eventReason: cause === 'finish' ? 'engine' : 'user' });
}

/** Same, for the shot owning `takeId`'s card (a card without a shot is a no-op). */
export function syncShotStageForTake(tx: Pick<ProjectTx, 'sqlite' | 'orm'>, env: StageEnv, takeId: string, cause: ShotStageCause): void {
  const r = tx.sqlite.prepare('SELECT c.shot_id AS s FROM take t JOIN card c ON c.id = t.card_id WHERE t.id = ?').get(takeId) as { s: string | null } | undefined;
  if (r?.s) syncShotStage(tx, env, r.s, cause);
}

/** Same, for an attempt's take. */
export function syncShotStageForAttempt(tx: Pick<ProjectTx, 'sqlite' | 'orm'>, env: StageEnv, attemptId: string, cause: ShotStageCause): void {
  const r = tx.sqlite.prepare('SELECT take_id AS t FROM attempt WHERE id = ?').get(attemptId) as { t: string } | undefined;
  if (r !== undefined) syncShotStageForTake(tx, env, r.t, cause);
}

/** Engine-side call (tracker, storage, recovery): the take just changed state inside `tx`; keeps the shot stage in step. */
export function syncShotStageEngine(
  tx: Pick<ProjectTx, 'sqlite' | 'orm'>,
  project: Pick<OpenProject, 'id' | 'events'>,
  now: number,
  takeId: string,
  cause: ShotStageCause = 'finish',
): void {
  syncShotStageForTake(tx, { projectId: project.id, now, emit: (i) => project.events.emit(i) }, takeId, cause);
}
