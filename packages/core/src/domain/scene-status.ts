// Scene row status (04 §6): not_approved, reopened, approved, in_progress, all_shots_approved.
import type { SceneDetailResult } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';

/**
 * While `approved_at` is null: `reopened` when the scene's stage record has `reopen_count` > 0, else not approved. Once approved: every shot approved (and at least one shot) is
 * `all_shots_approved`; a shot that is not approved while any shot has a live take (work started) is `in_progress`;
 * otherwise `approved` (no shots node, no shots, or no take started).
 */
export function sceneStatus(db: SqliteDb, sceneId: string, approvedAt: number | null): SceneDetailResult['status'] {
  if (approvedAt === null) {
    const rec = db
      .prepare("SELECT reopen_count AS n FROM stage_record WHERE subject_type = 'scene' AND subject_id = ? AND stage = 'scene'")
      .get(sceneId) as { n: number } | undefined;
    return rec !== undefined && rec.n > 0 ? 'reopened' : 'not_approved';
  }
  const shots = db.prepare('SELECT id, status FROM shot WHERE scene_id = ?').all(sceneId) as { id: string; status: string }[];
  if (shots.length === 0) return 'approved';
  if (shots.every((s) => s.status === 'approved')) return 'all_shots_approved';
  const started = db
    .prepare('SELECT 1 FROM take t JOIN card c ON c.id = t.card_id JOIN shot s ON s.id = c.shot_id WHERE s.scene_id = ? AND t.deleted_at IS NULL LIMIT 1')
    .get(sceneId);
  return started === undefined ? 'approved' : 'in_progress';
}
